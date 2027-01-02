import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import prisma from '@/infrastructure/db/prisma/client';
import { badRequest, conflict, notFound } from '@/core/errors';
import { adjustStockAtomic, assertAdjustableProduct, inventoryMode } from '@/core/inventory/stock-policy';
import { parseStockQuantity } from '@/core/inventory/stock-input';
import { addDaysToKey, calendarDayRangeFromKey, isDateKey } from '@/lib/business-day';

export const STOCK_MOVEMENT_TYPES = new Set([
  'SALE_DEDUCTION', 'SALE_REVERSAL', 'PURCHASE_IN', 'ADJUSTMENT', 'WASTE', 'RETURN',
]);
const BULK_REFERENCE = 'BULK_ADJUST:';

const TX_OPTIONS = { maxWait: 10000, timeout: 30000 };
const round = (n) => Math.round((Number(n) + Number.EPSILON) * 10000) / 10000;

export const adjustSchema = z.object({
  targetType: z.enum(['PRODUCT', 'INGREDIENT']),
  targetId: z.number().int().positive(),
  delta: z.number().refine((v) => v !== 0, 'El ajuste no puede ser 0'),
  type: z.enum(['ADJUSTMENT', 'PURCHASE_IN', 'WASTE', 'RETURN']).default('ADJUSTMENT'),
  reason: z.string().max(200).optional(),
});

export const bulkAdjustSchema = z.object({
  items: z.array(z.object({
    targetType: z.enum(['PRODUCT', 'INGREDIENT']),
    targetId: z.number().int().positive(),
    stock: z.union([z.number(), z.string()]).transform((raw, ref) => {
      const parsed = parseStockQuantity(raw);
      if (!parsed.ok) {
        ref.addIssue({ code: 'custom', message: parsed.error });
        return z.NEVER;
      }
      return parsed.value;
    }),
  })).min(1).max(200),
  reason: z.string().max(200).optional(),
});

export async function getInventoryOverview(ctx, { q = '', lowOnly = false } = {}) {
  const term = String(q).trim();
  const contains = term ? { name: { contains: term } } : {};
  const composedFilter = inventoryMode(ctx) === 'DIRECT_ONLY'
    ? {}
    : { ingredients: { none: {} }, hasDirectStock: true };
  const [products, ingredients, categories] = await Promise.all([
    prisma.product.findMany({
      where: { tenantId: ctx.tenantId, isActive: true, ...composedFilter, ...contains },
      include: { inventoryCategory: true },
      orderBy: { name: 'asc' },
    }),
    prisma.ingredient.findMany({
      where: { tenantId: ctx.tenantId, ...contains },
      include: { category: true, provider: true },
      orderBy: { name: 'asc' },
    }),
    prisma.category.findMany({
      where: { tenantId: ctx.tenantId, isInventory: true, isActive: true },
      orderBy: { name: 'asc' },
      select: { id: true, name: true },
    }),
  ]);

  const lastUpdated = new Map();
  const productIds = products.map((p) => p.id);
  const ingredientIds = ingredients.map((i) => i.id);
  if (productIds.length || ingredientIds.length) {
    const movements = await prisma.inventoryMovement.findMany({
      where: {
        tenantId: ctx.tenantId,
        OR: [
          ...(productIds.length ? [{ targetType: 'PRODUCT', productId: { in: productIds } }] : []),
          ...(ingredientIds.length ? [{ targetType: 'INGREDIENT', ingredientId: { in: ingredientIds } }] : []),
        ],
      },
      orderBy: { createdAt: 'desc' },
      select: { targetType: true, productId: true, ingredientId: true, createdAt: true },
    });
    for (const m of movements) {
      const key = `${m.targetType}:${m.productId ?? m.ingredientId}`;
      if (!lastUpdated.has(key)) lastUpdated.set(key, m.createdAt);
    }
  }

  const rows = [
    ...products.map((p) => ({
      targetType: 'PRODUCT',
      id: p.id,
      name: p.name,
      stock: p.stock,
      minStock: p.minStock,
      unit: p.typeUnity ?? 'und',
      categoryId: p.inventoryCategoryId ?? null,
      category: p.inventoryCategory?.name ?? 'Sin categoría',
      providerName: null,
      lastUpdatedAt: lastUpdated.get(`PRODUCT:${p.id}`) ?? p.updatedAt,
    })),
    ...ingredients.map((i) => ({
      targetType: 'INGREDIENT',
      id: i.id,
      name: i.name,
      stock: i.stock,
      minStock: i.minStock,
      unit: i.typeUnity ?? 'und',
      categoryId: i.categoryId ?? null,
      category: i.category?.name ?? 'Sin categoría',
      providerName: i.provider?.name ?? null,
      lastUpdatedAt: lastUpdated.get(`INGREDIENT:${i.id}`) ?? i.updatedAt,
    })),
  ];
  const filtered = lowOnly ? rows.filter((r) => r.stock <= r.minStock) : rows;
  const groups = new Map(categories.map((c) => [c.id, { id: c.id, name: c.name, items: [] }]));
  const uncategorized = { id: null, name: 'Sin categoría', items: [] };
  for (const row of filtered) {
    const group = groups.get(row.categoryId) ?? uncategorized;
    group.items.push(row);
  }
  let groupedCategories = [...groups.values(), uncategorized].filter((g) => g.items.length > 0);
  const orders = ctx.userId ? await prisma.inventoryDisplayOrder.findMany({ where: { tenantId: ctx.tenantId, userId: ctx.userId }, select: { targetType: true, targetId: true, position: true } }) : [];
  const byName = (a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' });
  const applyOrder = (list, type, keyFn) => {
    const pos = new Map(orders.filter((o) => o.targetType === type).map((o) => [String(o.targetId), o.position]));
    return [...list].sort((a, b) => {
      const ka = keyFn(a); const kb = keyFn(b);
      const pa = pos.has(ka); const pb = pos.has(kb);
      if (pa && pb) return pos.get(ka) - pos.get(kb) || byName(a, b);
      if (pa) return -1; if (pb) return 1; return byName(a, b);
    });
  };
  groupedCategories = applyOrder(groupedCategories, 'CATEGORY', (g) => String(g.id ?? 0)).map((g) => {
    // items can be PRODUCT or INGREDIENT mixed; order each by its own type key
    const pos = new Map(orders.filter((o) => o.targetType === 'PRODUCT' || o.targetType === 'INGREDIENT').map((o) => [`${o.targetType}:${o.targetId}`, o.position]));
    const items = [...g.items].sort((a, b) => {
      const ka = `${a.targetType}:${a.id}`; const kb = `${b.targetType}:${b.id}`;
      const pa = pos.has(ka); const pb = pos.has(kb);
      if (pa && pb) return pos.get(ka) - pos.get(kb) || byName(a, b);
      if (pa) return -1; if (pb) return 1; return byName(a, b);
    });
    return { ...g, items };
  });
  const hasUncatOrder = orders.some((o) => o.targetType === 'CATEGORY' && Number(o.targetId) === 0);
  if (!hasUncatOrder) groupedCategories.sort((a, b) => ((a.id == null) - (b.id == null)) || 0);
  return { categories: groupedCategories, items: filtered, hasCustomOrder: orders.length > 0 };
}

export async function adjustInventory(ctx, raw) {
  const input = adjustSchema.parse(raw);
  return prisma.$transaction((tx) =>
    adjustStockAtomic(tx, ctx, {
      targetType: input.targetType,
      targetId: input.targetId,
      delta: input.delta,
      type: input.type,
      reference: input.reason ? `ADJUST:${input.reason}`.slice(0, 190) : 'ADJUST:MANUAL',
    }), TX_OPTIONS
  );
}

export async function bulkAdjustInventory(ctx, raw) {
  const input = bulkAdjustSchema.parse(raw);
  const groupId = randomUUID();
  const reference = `BULK_ADJUST:${input.reason ?? 'MANUAL'}`.slice(0, 190);
  return prisma.$transaction(async (tx) => {
    const productIds = [...new Set(input.items.filter((i) => i.targetType === 'PRODUCT').map((i) => i.targetId))];
    const ingredientIds = [...new Set(input.items.filter((i) => i.targetType === 'INGREDIENT').map((i) => i.targetId))];
    const [products, ingredients] = await Promise.all([
      productIds.length
        ? tx.product.findMany({ where: { tenantId: ctx.tenantId, id: { in: productIds } }, select: { id: true, name: true, stock: true } })
        : [],
      ingredientIds.length
        ? tx.ingredient.findMany({ where: { tenantId: ctx.tenantId, id: { in: ingredientIds } }, select: { id: true, name: true, stock: true } })
        : [],
    ]);
    const productMap = new Map(products.map((p) => [p.id, p]));
    const ingredientMap = new Map(ingredients.map((i) => [i.id, i]));
    const movements = [];

    for (const item of input.items) {
      const isIngredient = item.targetType === 'INGREDIENT';
      const current = isIngredient ? ingredientMap.get(item.targetId) : productMap.get(item.targetId);
      if (!current) throw notFound('Recurso no encontrado para ajuste');
      if (!isIngredient) await assertAdjustableProduct(tx, ctx, item.targetId);
      const nextStock = round(item.stock);
      const delta = round(nextStock - round(current.stock));
      if (delta === 0) continue;
      const delegate = isIngredient ? tx.ingredient : tx.product;
      const updated = await delegate.updateMany({
        where: { id: current.id, tenantId: ctx.tenantId, stock: current.stock },
        data: { stock: nextStock },
      });
      if (updated.count !== 1) throw conflict(`Stock modificado simultáneamente: ${current.name}`);
      movements.push(await tx.inventoryMovement.create({
        data: {
          tenantId: ctx.tenantId,
          branchId: ctx.branchId,
          type: 'ADJUSTMENT',
          targetType: item.targetType,
          ingredientId: isIngredient ? current.id : null,
          productId: isIngredient ? null : current.id,
          createdById: ctx.userId ?? null,
          delta,
          stockAfter: nextStock,
          groupId,
          reference,
        },
      }));
    }
    return { groupId, updatedCount: movements.length, movements };
  }, TX_OPTIONS);
}

export function movementGroupWhere(movement) {
  if (movement.groupId) return { groupId: movement.groupId };
  if (movement.reference && /^(SALE|VOID_SALE):/.test(movement.reference)) return { reference: movement.reference };
  if (movement.saleId) return { saleId: movement.saleId };
  return { id: movement.id };
}

export async function getMovementDetail(ctx, id) {
  const movement = await prisma.inventoryMovement.findFirst({
    where: { id: Number(id), tenantId: ctx.tenantId, branchId: ctx.branchId },
  });
  if (!movement) throw notFound('Movimiento no encontrado');
  const where = { tenantId: ctx.tenantId, branchId: ctx.branchId, ...movementGroupWhere(movement) };
  const items = await prisma.inventoryMovement.findMany({
    where,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    include: { createdBy: { select: { id: true, username: true } } },
  });
  const productIds = [...new Set(items.filter((m) => m.targetType === 'PRODUCT' && m.productId).map((m) => m.productId))];
  const ingredientIds = [...new Set(items.filter((m) => m.targetType === 'INGREDIENT' && m.ingredientId).map((m) => m.ingredientId))];
  const [productRows, ingredientRows] = await Promise.all([
    productIds.length
      ? prisma.product.findMany({ where: { tenantId: ctx.tenantId, id: { in: productIds } }, select: { id: true, name: true, typeUnity: true } })
      : [],
    ingredientIds.length
      ? prisma.ingredient.findMany({ where: { tenantId: ctx.tenantId, id: { in: ingredientIds } }, select: { id: true, name: true, typeUnity: true } })
      : [],
  ]);
  const productMap = new Map(productRows.map((p) => [p.id, p]));
  const ingredientMap = new Map(ingredientRows.map((i) => [i.id, i]));
  return {
    group: {
      key: movement.groupId ?? movement.reference ?? `MOV:${movement.id}`,
      type: movement.type,
      reference: movement.reference,
      createdAt: movement.createdAt,
      userName: items[0]?.createdBy?.username ?? 'Sistema',
    },
    total: items.length,
    items: items.map((m) => {
      const target = m.targetType === 'INGREDIENT' ? ingredientMap.get(m.ingredientId) : productMap.get(m.productId);
      return {
        id: m.id,
        type: m.type,
        targetType: m.targetType,
        targetId: m.ingredientId ?? m.productId,
        targetName: target?.name ?? `${m.targetType} #${m.ingredientId ?? m.productId}`,
        unit: target?.typeUnity ?? 'und',
        delta: m.delta,
        stockBefore: round(m.stockAfter - m.delta),
        stockAfter: m.stockAfter,
        reference: m.reference,
        createdAt: m.createdAt,
        userName: m.createdBy?.username ?? 'Sistema',
      };
    }),
  };
}

// Colapsa todas las filas de una actualización masiva (BULK_ADJUST:*) en un renglón
// con título agrupador, conservando el id representativo para abrir /movements/[id]/detail.
export function groupMovementRows(rows) {
  const groups = new Map();
  const entries = [];
  for (const row of rows) {
    const reference = String(row.reference ?? '');
    if (reference.startsWith(BULK_REFERENCE)) {
      const key = row.groupId ? `g:${row.groupId}` : `r:${reference}`;
      let group = groups.get(key);
      if (!group) {
        group = {
          ...row,
          isGroup: true,
          type: 'BULK_ADJUST',
          title: reference.slice(BULK_REFERENCE.length) || 'Actualización masiva',
          itemCount: 0,
        };
        groups.set(key, group);
        entries.push(group);
      }
      group.itemCount += 1;
      continue;
    }
    entries.push({ ...row, isGroup: false, title: row.targetName, itemCount: 1 });
  }
  return entries;
}

export async function getMovements(ctx, {
  targetType, targetId, q = '', type = '', from = '', to = '', page = 1, limit = 60,
} = {}) {
  const where = { tenantId: ctx.tenantId, branchId: ctx.branchId };
  if (targetType) where.targetType = targetType;
  if (targetId) where[targetType === 'INGREDIENT' ? 'ingredientId' : 'productId'] = Number(targetId);
  if (type === 'BULK_ADJUST') where.reference = { startsWith: BULK_REFERENCE };
  else if (STOCK_MOVEMENT_TYPES.has(type)) where.type = type;
  const createdAt = {};
  if (isDateKey(from)) createdAt.gte = calendarDayRangeFromKey(from).start;
  if (isDateKey(to)) createdAt.lt = calendarDayRangeFromKey(addDaysToKey(to, 1)).start;
  if (Object.keys(createdAt).length) where.createdAt = createdAt;

  // Escaneo acotado de los movimientos más recientes que cumplen los filtros de BD;
  // el filtro libre se aplica también sobre nombre de producto/ingrediente resuelto.
  const raw = await prisma.inventoryMovement.findMany({
    where,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 500,
    include: { createdBy: { select: { id: true, username: true } } },
  });
  const productIds = [...new Set(raw.filter((m) => m.targetType === 'PRODUCT' && m.productId).map((m) => m.productId))];
  const ingredientIds = [...new Set(raw.filter((m) => m.targetType === 'INGREDIENT' && m.ingredientId).map((m) => m.ingredientId))];
  const [productRows, ingredientRows] = await Promise.all([
    productIds.length
      ? prisma.product.findMany({ where: { tenantId: ctx.tenantId, id: { in: productIds } }, select: { id: true, name: true, typeUnity: true } })
      : [],
    ingredientIds.length
      ? prisma.ingredient.findMany({ where: { tenantId: ctx.tenantId, id: { in: ingredientIds } }, select: { id: true, name: true, typeUnity: true } })
      : [],
  ]);
  const productMap = new Map(productRows.map((p) => [p.id, p]));
  const ingredientMap = new Map(ingredientRows.map((i) => [i.id, i]));
  const mapped = raw.map((m) => {
    const target = m.targetType === 'INGREDIENT' ? ingredientMap.get(m.ingredientId) : productMap.get(m.productId);
    return {
      ...m,
      targetName: target?.name ?? `${m.targetType} #${m.ingredientId ?? m.productId}`,
      unit: target?.typeUnity ?? 'und',
      stockBefore: round(m.stockAfter - m.delta),
      userName: m.createdBy?.username ?? 'Sistema',
    };
  });
  const term = String(q).trim().toLowerCase();
  const matched = term
    ? mapped.filter((m) => [m.targetName, m.userName, m.reference, m.type].some((v) => String(v ?? '').toLowerCase().includes(term)))
    : mapped;
  const grouped = groupMovementRows(matched);
  const take = Math.min(Math.max(Number(limit) || 60, 1), 200);
  const pageNum = Math.max(Number(page) || 1, 1);
  return {
    items: grouped.slice((pageNum - 1) * take, pageNum * take),
    total: grouped.length,
    page: pageNum,
    limit: take,
  };
}
