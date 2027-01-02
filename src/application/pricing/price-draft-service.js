import { z } from 'zod';
import prisma from '@/infrastructure/db/prisma/client';
import { badRequest, conflict, notFound } from '@/core/errors';
import { calculateRappiPrice } from '@/core/sales/pricing';

const priceDraftItemSchema = z.object({
  productId: z.number().int().positive(),
  draftPrice: z.number().min(0),
  notes: z.string().max(300).nullable().optional(),
});

const createBatchSchema = z.object({
  name: z.string().min(1).max(120),
  notes: z.string().max(1000).nullable().optional(),
  items: z.array(priceDraftItemSchema).default([]),
});

const updateDraftSchema = z.object({
  draftPrice: z.number().min(0).optional(),
  notes: z.string().max(300).nullable().optional(),
  isSelected: z.boolean().optional(),
});

async function rappiMarginPercent(tx, ctx) {
  const tenant = await tx.tenant.findUnique({ where: { id: ctx.tenantId }, select: { rappiMarginPercent: true } });
  return Number(tenant?.rappiMarginPercent ?? 35);
}

export async function listBatches(ctx) {
  const batches = await prisma.priceDraftBatch.findMany({
    where: { tenantId: ctx.tenantId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    include: { items: { include: { product: { select: { id: true, name: true, barcode: true, category: { select: { name: true } } } } } } },
  });
  return batches.map((batch) => ({
    ...batch,
    items: batch.items.map((i) => ({ ...i, product: { ...i.product, category: i.product.category?.name ?? 'Desconocida' } })),
  }));
}

export async function createBatch(ctx, raw) {
  const data = createBatchSchema.parse(raw);
  return prisma.$transaction(async (tx) => {
    const products = await tx.product.findMany({
      where: { tenantId: ctx.tenantId, id: { in: data.items.map((i) => i.productId) } },
      select: { id: true, price: true },
    });
    const priceById = new Map(products.map((p) => [p.id, p.price]));
    const validItems = data.items.filter((i) => priceById.has(i.productId));
    if (validItems.length !== data.items.length) throw badRequest('Algunos productos no existen en este tenant');
    const percent = await rappiMarginPercent(tx, ctx);

    return tx.priceDraftBatch.create({
      data: {
        tenantId: ctx.tenantId,
        name: data.name,
        notes: data.notes ?? null,
        createdById: ctx.userId,
        items: {
          create: validItems.map((i) => ({
            tenantId: ctx.tenantId,
            productId: i.productId,
            currentPrice: priceById.get(i.productId),
            draftPrice: i.draftPrice,
            draftRappiPrice: calculateRappiPrice(i.draftPrice, percent),
            notes: i.notes ?? null,
          })),
        },
      },
      include: { items: { include: { product: true } } },
    });
  });
}

export async function addBatchItems(ctx, batchId, raw) {
  const data = z.object({ items: z.array(priceDraftItemSchema).min(1) }).parse(raw);
  return prisma.$transaction(async (tx) => {
    const batch = await tx.priceDraftBatch.findFirst({
      where: { id: Number(batchId), tenantId: ctx.tenantId },
    });
    if (!batch) throw notFound('Lote no encontrado');
    if (batch.status !== 'DRAFT') throw conflict('Solo se pueden editar lotes en DRAFT');
    const products = await tx.product.findMany({
      where: { tenantId: ctx.tenantId, id: { in: data.items.map((i) => i.productId) } },
      select: { id: true, price: true },
    });
    const priceById = new Map(products.map((p) => [p.id, p.price]));
    const percent = await rappiMarginPercent(tx, ctx);
    for (const item of data.items) {
      if (!priceById.has(item.productId)) throw badRequest(`Producto ${item.productId} no válido`);
      const draftRappiPrice = calculateRappiPrice(item.draftPrice, percent);
      await tx.productPriceDraft.upsert({
        where: { batchId_productId: { batchId: batch.id, productId: item.productId } },
        create: {
          tenantId: ctx.tenantId,
          batchId: batch.id,
          productId: item.productId,
          currentPrice: priceById.get(item.productId),
          draftPrice: item.draftPrice,
          draftRappiPrice,
          notes: item.notes ?? null,
        },
        update: {
          draftPrice: item.draftPrice,
          draftRappiPrice,
          notes: item.notes ?? null,
        },
      });
    }
    return tx.priceDraftBatch.findUnique({
      where: { id: batch.id },
      include: { items: { include: { product: true } } },
    });
  });
}

export async function updateDraft(ctx, draftId, raw) {
  const data = updateDraftSchema.parse(raw);
  return prisma.$transaction(async (tx) => {
    const draft = await tx.productPriceDraft.findFirst({
      where: { id: Number(draftId), tenantId: ctx.tenantId },
      include: { batch: true },
    });
    if (!draft) throw notFound('Borrador no encontrado');
    if (draft.batch.status !== 'DRAFT') throw conflict('El lote ya fue publicado o cancelado');
    return tx.productPriceDraft.update({ where: { id: draft.id }, data });
  });
}

export async function publishBatch(ctx, batchId) {
  return prisma.$transaction(async (tx) => {
    const batch = await tx.priceDraftBatch.findFirst({
      where: { id: Number(batchId), tenantId: ctx.tenantId },
      include: { items: { where: { isSelected: true } } },
    });
    if (!batch) throw notFound('Lote no encontrado');
    if (batch.status !== 'DRAFT') throw conflict('El lote ya fue publicado o cancelado');
    const percent = await rappiMarginPercent(tx, ctx);

    for (const item of batch.items) {
      const product = await tx.product.findFirst({
        where: { id: item.productId, tenantId: ctx.tenantId },
        select: { id: true, price: true, rappiPrice: true },
      });
      if (!product) continue;
      const newRappi = calculateRappiPrice(item.draftPrice, percent);
      await tx.product.update({
        where: { id: product.id },
        data: { price: item.draftPrice, rappiPrice: newRappi },
      });
      await tx.priceHistory.create({
        data: {
          tenantId: ctx.tenantId,
          productId: product.id,
          batchId: batch.id,
          oldPrice: product.price,
          newPrice: item.draftPrice,
          oldRappi: calculateRappiPrice(product.price, percent),
          newRappi,
          changedById: ctx.userId,
        },
      });
    }

    return tx.priceDraftBatch.update({
      where: { id: batch.id },
      data: {
        status: 'PUBLISHED',
        publishedAt: new Date(),
        publishedById: ctx.userId,
      },
      include: { items: { include: { product: true } } },
    });
  });
}

export async function cancelBatch(ctx, batchId) {
  const batch = await prisma.priceDraftBatch.findFirst({
    where: { id: Number(batchId), tenantId: ctx.tenantId },
  });
  if (!batch) throw notFound('Lote no encontrado');
  if (batch.status !== 'DRAFT') throw conflict('Solo lotes DRAFT pueden cancelarse');
  return prisma.priceDraftBatch.update({ where: { id: batch.id }, data: { status: 'CANCELLED' } });
}
