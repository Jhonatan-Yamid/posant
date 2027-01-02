import { z } from 'zod';
import prisma from '@/infrastructure/db/prisma/client';
import { badRequest, conflict, notFound } from '@/core/errors';
import { requirePermission } from '@/core/tenancy/context';
import { calculateChange, calculateRappiPrice, calculateSaleTotals, calculateStaffSaleTotals, roundMoney, splitPayments } from '@/core/sales/pricing';
import { ORDER_TYPES } from '@/core/sales/order-types';
import { MAX_TABLE_REFERENCE_LENGTH, normalizeTableReference } from '@/core/sales/table-reference';
import { expectedTotalsFromSales } from '@/core/cash/expected-totals';
import { businessDayKey, businessDayRangeFromKey, isDateKey } from '@/lib/business-day';
import { buildSalePipeline } from '@/modules/pipelines/sale-pipeline';

// DB remota puede tardar varios segundos por query; evita P2028 en transacciones interactivas.
const TX_OPTIONS = { maxWait: 10000, timeout: 30000 };

const additionSchema = z.object({
  additionId: z.number().int().positive().nullable().optional(),
  name: z.string().min(1).max(120),
  price: z.number().min(0),
});

const itemSchema = z.object({
  productId: z.number().int().positive(),
  quantity: z.number().positive(),
  unitPrice: z.number().min(0).optional(),
  observation: z.string().max(500).nullable().optional(),
  additions: z.array(additionSchema).default([]),
});

export const saleSchema = z.object({
  items: z.array(itemSchema).min(1, 'Agregue al menos un producto'),
  gameId: z.number().int().positive().nullable().optional(),
  table: z.string().max(MAX_TABLE_REFERENCE_LENGTH).optional(),
  orderType: z.enum(ORDER_TYPES).default('DINE_IN'),
  deliveryAddress: z.string().max(300).nullable().optional(),
  // Informativo: no altera subtotal/total/pagos. Solo aplica a DELIVERY.
  deliveryFee: z.number().min(0).default(0),
  generalObservation: z.string().max(1000).nullable().optional(),
  discountPercent: z.number().min(0).max(100).default(0),
  channel: z.enum(['POS', 'RAPPI']).default('POS'),
  paymentType: z.enum(['CASH', 'TRANSFER', 'CARD', 'MIXED']).optional(),
  cashReceived: z.number().min(0).nullable().optional(),
  payments: z
    .array(
      z.object({
        method: z.enum(['CASH', 'TRANSFER', 'CARD', 'MIXED']),
        amount: z.number().min(0),
        reference: z.string().max(120).nullable().optional(),
      })
    )
    .optional(),
  payNow: z.boolean().default(false),
  isStaffSale: z.boolean().default(false),
});

function validateCapabilities(ctx, data) {
  const cap = ctx.capabilities;
  if (data.discountPercent > 0) requirePermission(ctx, 'sales:discount');
  if (data.isStaffSale && data.payNow) throw badRequest('Una venta «Para mí» no se cobra en caja; se registra como deuda de nómina');
  if (data.gameId && !cap.usesGames) throw badRequest('Juegos de mesa no están habilitados para este negocio');
  if (data.table && !cap.usesTables) throw badRequest('Mesas no están habilitadas para este negocio');
  if (data.orderType === 'DELIVERY' && !cap.usesDeliveryAddress) {
    throw badRequest('Domicilio no está habilitado para este negocio');
  }
  if (data.orderType === 'DELIVERY' && !data.deliveryAddress) {
    throw badRequest('La dirección de domicilio es obligatoria');
  }
}

function normalizeDeliveryFee(data) {
  return data.orderType === 'DELIVERY' ? roundMoney(Number(data.deliveryFee ?? 0)) : 0;
}

function assertTableReference(ctx, data) {
  const result = normalizeTableReference({
    orderType: data.orderType,
    table: data.table,
    usesTables: ctx.capabilities?.usesTables ?? false,
  });
  if (result.error) throw badRequest(result.error);
  return result.value;
}

async function loadEnrichedItems(tx, ctx, items, tenant = null) {
  const ids = [...new Set(items.map((i) => i.productId))];
  const products = await tx.product.findMany({
    where: { tenantId: ctx.tenantId, id: { in: ids }, isActive: true },
    include: {
      ingredients: {
        include: { ingredient: true },
      },
    },
  });
  const tenantRow = tenant ?? await tx.tenant.findUnique({ where: { id: ctx.tenantId }, select: { rappiMarginPercent: true } });
  const percent = Number(tenantRow?.rappiMarginPercent ?? 35);
  const byId = new Map(products.map((p) => [p.id, p]));
  return items.map((item) => {
    const product = byId.get(item.productId);
    if (!product) throw badRequest(`Producto ${item.productId} no disponible`);
    // El POS envía siempre unitPrice (snapshot del precio de catálogo); solo
    // requiere permiso de descuento si el precio fue modificado respecto al catálogo.
    const hasCustomPrice = item.unitPrice != null && Math.abs(Number(item.unitPrice) - Number(product.price)) > 0.001;
    if (hasCustomPrice) requirePermission(ctx, 'sales:discount');
    return {
      ...item,
      unitPrice: item.unitPrice ?? product.price,
      rappiPrice: calculateRappiPrice(product.price, percent),
      product,
    };
  });
}

async function activeSession(tx, ctx) {
  return tx.cashRegisterSession.findFirst({
    where: { tenantId: ctx.tenantId, branchId: ctx.branchId, closedAt: null },
    orderBy: { openedAt: 'desc' },
  });
}

async function createSalePayments(tx, ctx, saleId, total, input) {
  const method = input.paymentType ?? 'CASH';
  const rows = splitPayments(total, method, input.payments);
  const cashReceived = input.cashReceived ?? (method === 'CASH' ? total : null);
  const changeAmount = calculateChange(total, cashReceived, method);
  await tx.salePayment.createMany({
    data: rows.map((r) => ({
      tenantId: ctx.tenantId,
      saleId,
      method: r.method,
      amount: r.amount,
      reference: r.reference,
    })),
  });
  return { cashReceived, changeAmount, paymentType: method };
}

export async function createSale(ctx, rawInput) {
  requirePermission(ctx, 'sales:create');
  const data = saleSchema.parse(rawInput);
  validateCapabilities(ctx, data);
  const table = assertTableReference(ctx, data);

  const pipeline = buildSalePipeline(ctx);
  const result = await prisma.$transaction(async (tx) => {
    const tenant = await tx.tenant.findUnique({ where: { id: ctx.tenantId } });
    const items = await loadEnrichedItems(tx, ctx, data.items, tenant);
    const staffDiscountPercent = data.isStaffSale ? Number(tenant?.staffDiscountPercent ?? 0) : 0;
    const totals = data.isStaffSale
      ? (() => {
          const staff = calculateStaffSaleTotals(items.map((i) => ({ ...i, isStaffDiscountExempt: i.product.isStaffDiscountExempt })), { discountPercent: staffDiscountPercent, channel: data.channel });
          return { subtotal: staff.subtotal, totalAmount: staff.totalAmount, staffDiscountAmount: staff.discountAmount };
        })()
      : calculateSaleTotals(items, { discountPercent: data.discountPercent, taxPercentage: 0, channel: data.channel });
    const session = data.isStaffSale ? null : await activeSession(tx, ctx);
    if (!session && !data.isStaffSale) throw conflict('Debe abrir caja antes de crear ventas');

    const deliveryFee = normalizeDeliveryFee(data);
    const sale = await tx.sale.create({
      data: {
        tenantId: ctx.tenantId,
        branchId: ctx.branchId,
        cashSessionId: session?.id ?? null,
        isStaffSale: data.isStaffSale,
        staffUserId: data.isStaffSale ? ctx.userId : null,
        staffDiscountPercent,
        staffDiscountAmount: data.isStaffSale ? totals.staffDiscountAmount : 0,
        staffDebtAmount: data.isStaffSale ? totals.totalAmount : 0,
        userId: ctx.userId,
        gameId: data.gameId ?? null,
        status: data.payNow ? 'PAID' : 'OPEN',
        orderType: data.orderType,
        table,
        deliveryAddress: data.deliveryAddress ?? null,
        deliveryFee,
        generalObservation: data.generalObservation ?? null,
        discountPercent: data.discountPercent,
        subtotal: totals.subtotal,
        totalAmount: totals.totalAmount,
        paymentType: data.paymentType ?? 'CASH',
      },
    });

    for (const item of items) {
      const sp = await tx.saleProduct.create({
        data: {
          tenantId: ctx.tenantId,
          saleId: sale.id,
          productId: item.productId,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          observation: item.observation ?? null,
        },
      });
      if (item.additions?.length) {
        await tx.saleProductAddition.createMany({
          data: item.additions.map((a) => ({
            tenantId: ctx.tenantId,
            saleProductId: sp.id,
            name: a.name,
            price: a.price,
            additionId: a.additionId ?? null,
          })),
        });
      }
    }

    const inventoryResult = await pipeline.run('beforeCommit', { tx, sale, products: items });

    let paymentResult = { cashReceived: null, changeAmount: 0 };
    if (data.payNow) {
      paymentResult = await createSalePayments(tx, ctx, sale.id, totals.totalAmount, {
        ...data,
        paymentType: data.paymentType ?? 'CASH',
      });
      await tx.sale.update({
        where: { id: sale.id },
        data: paymentResult,
      });
    }

    const full = await tx.sale.findUnique({
      where: { id: sale.id },
      include: {
        products: { include: { additions: true, product: true } },
        payments: true,
        game: true,
      },
    });
    return { sale: full, warnings: inventoryResult[0]?.warnings ?? [] };
  }, TX_OPTIONS);

  const tenant = await prisma.tenant.findUnique({ where: { id: ctx.tenantId } });
  const branch = await prisma.branch.findFirst({ where: { id: ctx.branchId, tenantId: ctx.tenantId } });
  await pipeline.run('afterCommit', { sale: result.sale, branch, tenant });

  return result;
}

export async function paySale(ctx, saleId, rawInput) {
  requirePermission(ctx, 'sales:pay');
  const input = z
    .object({
      paymentType: z.enum(['CASH', 'TRANSFER', 'CARD', 'MIXED']),
      cashReceived: z.number().min(0).nullable().optional(),
      payments: z
        .array(
          z.object({
            method: z.enum(['CASH', 'TRANSFER', 'CARD', 'MIXED']),
            amount: z.number().min(0),
            reference: z.string().max(120).nullable().optional(),
          })
        )
        .optional(),
      discountPercent: z.number().min(0).max(100).optional(),
    })
    .parse(rawInput);

  if (input.discountPercent != null && input.discountPercent > 0) {
    requirePermission(ctx, 'sales:discount');
  }

  return prisma.$transaction(async (tx) => {
    const sale = await tx.sale.findFirst({
      where: { id: Number(saleId), tenantId: ctx.tenantId, branchId: ctx.branchId },
    });
    if (!sale) throw notFound('Venta no encontrada');
    if (sale.isStaffSale) throw conflict('Las ventas «Para mí» se liquidan en Nómina, no se cobran en caja');
    if (sale.status === 'VOIDED') throw conflict('La venta está anulada');
    if (sale.status === 'PAID') throw conflict('La venta ya fue cobrada');

    await tx.salePayment.deleteMany({ where: { saleId: sale.id, tenantId: ctx.tenantId } });
    const total = roundMoney(input.discountPercent != null ? (sale.subtotal * (100 - input.discountPercent)) / 100 : sale.totalAmount);
    const paymentResult = await createSalePayments(tx, ctx, sale.id, total, input);

    const paid = await tx.sale.update({
      where: { id: sale.id },
      data: {
        status: 'PAID',
        totalAmount: total,
        discountPercent: input.discountPercent ?? sale.discountPercent,
        paymentType: input.paymentType,
        ...paymentResult,
      },
      include: { products: { include: { additions: true, product: { include: { category: true } } } }, payments: true },
    });
    return flattenSaleCategories(paid);
  }, TX_OPTIONS);
}

export async function updateSale(ctx, saleId, rawInput) {
  requirePermission(ctx, 'sales:update');
  const data = saleSchema.partial().parse(rawInput);
  if (!data.items) throw badRequest('Envíe los ítems actualizados de la comanda');
  validateCapabilities(ctx, {
    ...data,
    orderType: data.orderType ?? 'DINE_IN',
    discountPercent: data.discountPercent ?? 0,
    gameId: data.gameId ?? null,
    table: data.table ?? '',
  });

  const pipeline = buildSalePipeline(ctx);

  return prisma.$transaction(async (tx) => {
    const sale = await tx.sale.findFirst({
      where: { id: Number(saleId), tenantId: ctx.tenantId, branchId: ctx.branchId },
      include: { products: { include: { additions: true, product: { include: { ingredients: { include: { ingredient: true } } } } } } },
    });
    if (!sale) throw notFound('Venta no encontrada');
    if (sale.isStaffSale) throw conflict('No se puede editar una venta «Para mí»; anúle y cree una nueva');
    if (sale.status === 'VOIDED') throw conflict('No se puede editar una venta anulada');
    if (sale.status === 'PAID' && ctx.role !== 'ADMIN') {
      throw conflict('Solo ADMIN puede editar una venta ya cobrada');
    }
    const table = assertTableReference(ctx, {
      orderType: data.orderType ?? sale.orderType,
      table: data.table !== undefined ? data.table : sale.table,
    });

    // Reverse current deduction, then apply new deduction atomically.
    await pipeline.run('onVoid', { tx, sale, products: sale.products });

    await tx.saleProduct.deleteMany({ where: { saleId: sale.id, tenantId: ctx.tenantId } });
    const items = await loadEnrichedItems(tx, ctx, data.items);
    const totals = calculateSaleTotals(items, {
      discountPercent: data.discountPercent ?? sale.discountPercent,
      taxPercentage: 0,
      channel: data.channel ?? 'POS',
    });

    for (const item of items) {
      const sp = await tx.saleProduct.create({
        data: {
          tenantId: ctx.tenantId,
          saleId: sale.id,
          productId: item.productId,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          observation: item.observation ?? null,
        },
      });
      if (item.additions?.length) {
        await tx.saleProductAddition.createMany({
          data: item.additions.map((a) => ({
            tenantId: ctx.tenantId,
            saleProductId: sp.id,
            name: a.name,
            price: a.price,
            additionId: a.additionId ?? null,
          })),
        });
      }
    }

    const invResult = await pipeline.run('beforeCommit', { tx, sale, products: items });

    const nextOrderType = data.orderType ?? sale.orderType;
    const deliveryFee = normalizeDeliveryFee({ orderType: nextOrderType, deliveryFee: data.deliveryFee ?? sale.deliveryFee });
    let updateData = {
      gameId: data.gameId !== undefined ? data.gameId : sale.gameId,
      table,
      orderType: nextOrderType,
      deliveryAddress: data.deliveryAddress !== undefined ? data.deliveryAddress : sale.deliveryAddress,
      deliveryFee,
      generalObservation: data.generalObservation !== undefined ? data.generalObservation : sale.generalObservation,
      discountPercent: data.discountPercent ?? sale.discountPercent,
      subtotal: totals.subtotal,
      totalAmount: totals.totalAmount,
    };

    if (sale.status === 'PAID') {
      const method = data.paymentType ?? sale.paymentType;
      await tx.salePayment.deleteMany({ where: { saleId: sale.id, tenantId: ctx.tenantId } });
      const paymentResult = await createSalePayments(tx, ctx, sale.id, totals.totalAmount, {
        ...data,
        paymentType: method,
      });
      updateData = { ...updateData, paymentType: method, ...paymentResult };
    }

    const updated = await tx.sale.update({ where: { id: sale.id }, data: updateData });
    return {
      sale: {
        ...updated,
        products: await tx.saleProduct.findMany({ where: { saleId: sale.id }, include: { additions: true, product: true } }),
      },
      warnings: invResult[0]?.warnings ?? [],
    };
  }, TX_OPTIONS);
}

export async function recalculateCashSession(tx, ctx, sessionId) {
  if (!sessionId) return null;
  const session = await tx.cashRegisterSession.findFirst({
    where: { id: sessionId, tenantId: ctx.tenantId, branchId: ctx.branchId },
  });
  if (!session) return null;

  const paidSales = await tx.sale.findMany({
    where: {
      tenantId: ctx.tenantId,
      branchId: ctx.branchId,
      cashSessionId: sessionId,
      status: 'PAID',
    },
    include: { payments: true },
  });

  const { expectedCash, expectedCard, expectedTrans } = expectedTotalsFromSales(session.openingCash, paidSales);

  return tx.cashRegisterSession.update({
    where: { id: sessionId, tenantId: ctx.tenantId },
    data: {
      expectedCash,
      expectedCard,
      expectedTrans,
      ...(session.declaredCash != null
        ? { differenceCash: roundMoney(Number(session.declaredCash) - expectedCash) }
        : {}),
    },
  });
}

export async function voidSale(ctx, saleId, rawReason) {
  requirePermission(ctx, 'sales:void');
  const reason = z.string().max(500).optional().parse(rawReason) ?? 'Anulación administrativa';
  const pipeline = buildSalePipeline(ctx);

  return prisma.$transaction(async (tx) => {
    const sale = await tx.sale.findFirst({
      where: { id: Number(saleId), tenantId: ctx.tenantId, branchId: ctx.branchId },
      include: {
        products: {
          include: {
            additions: true,
            product: { include: { ingredients: { include: { ingredient: true } } } },
          },
        },
      },
    });
    if (!sale) throw notFound('Venta no encontrada');
    // Idempotency: never reverse stock twice.
    if (sale.status === 'VOIDED' || sale.stockReversed) {
      throw conflict('La venta ya fue anulada y su stock fue repuesto');
    }

    const invResult = await pipeline.run('onVoid', { tx, sale, products: sale.products });

    const voided = await tx.sale.update({
      where: { id: sale.id },
      data: {
        status: 'VOIDED',
        stockReversed: true,
        voidedAt: new Date(),
        voidedById: ctx.userId,
        voidReason: reason,
      },
      include: { products: { include: { additions: true, product: true } }, payments: true },
    });

    await recalculateCashSession(tx, ctx, sale.cashSessionId);
    return voided;
  }, TX_OPTIONS);
}

export async function listSales(ctx, { date, from, to, status, page = 1, limit = 50 } = {}) {
  requirePermission(ctx, 'sales:read');
  const where = { tenantId: ctx.tenantId, branchId: ctx.branchId, isStaffSale: false };
  if (status) where.status = status;
  if (date) {
    if (!isDateKey(String(date))) throw badRequest('Fecha inválida; use el formato YYYY-MM-DD');
    const { start, endExclusive } = businessDayRangeFromKey(String(date));
    where.createdAt = { gte: start, lt: endExclusive };
  } else if (from || to) {
    where.createdAt = {
      ...(from ? { gte: new Date(from) } : {}),
      ...(to ? { lte: new Date(to) } : {}),
    };
  }
  const take = Math.min(Math.max(Number(limit) || 50, 1), 200);
  const skip = (Math.max(Number(page) || 1, 1) - 1) * take;
  const [rawItems, total] = await Promise.all([
    prisma.sale.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take,
      include: {
        products: { include: { additions: true, product: { select: { id: true, name: true, barcode: true, category: { select: { name: true } } } } } },
        payments: true,
        game: true,
        user: { select: { id: true, username: true } },
      },
    }),
    prisma.sale.count({ where }),
  ]);
  return { items: rawItems.map(flattenSaleCategories), total, page: Number(page) || 1, limit: take };
}

export async function getDailySalesTotals(ctx, { date, now = new Date() } = {}) {
  requirePermission(ctx, 'sales:totals');
  const key = date ? String(date).slice(0, 10) : businessDayKey(now);
  if (!isDateKey(key)) throw badRequest('Fecha inválida; use el formato YYYY-MM-DD');
  const { start, endExclusive } = businessDayRangeFromKey(key);
  const where = {
    tenantId: ctx.tenantId,
    branchId: ctx.branchId,
    status: 'PAID',
    isStaffSale: false,
    createdAt: { gte: start, lt: endExclusive },
  };
  const [sales, count] = await Promise.all([
    prisma.sale.findMany({ where, include: { payments: true } }),
    prisma.sale.count({ where }),
  ]);
  const byMethod = sales.reduce(
    (acc, s) => {
      for (const p of s.payments) {
        if (acc[p.method] !== undefined) acc[p.method] = roundMoney(acc[p.method] + Number(p.amount));
      }
      return acc;
    },
    { CASH: 0, CARD: 0, TRANSFER: 0, MIXED: 0 }
  );
  return {
    count,
    total: roundMoney(sales.reduce((sum, r) => sum + Number(r.totalAmount), 0)),
    byMethod,
  };
}

function flattenSaleCategories(sale) {
  return {
    ...sale,
    products: sale.products.map((sp) => ({
      ...sp,
      product: { ...sp.product, category: sp.product?.category?.name ?? 'Desconocida' },
    })),
  };
}

export async function getSale(ctx, id) {
  requirePermission(ctx, 'sales:read');
  const sale = await prisma.sale.findFirst({
    where: { id: Number(id), tenantId: ctx.tenantId, branchId: ctx.branchId },
    include: {
      products: { include: { additions: true, product: { select: { id: true, name: true, barcode: true, category: { select: { name: true } } } } } },
      payments: true,
      game: true,
      user: { select: { id: true, username: true } },
      cashSession: true,
    },
  });
  if (!sale) throw notFound('Venta no encontrada');
  return flattenSaleCategories(sale);
}
