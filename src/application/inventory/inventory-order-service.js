import { z } from 'zod';
import prisma from '@/infrastructure/db/prisma/client';
import { badRequest } from '@/core/errors';

const orderItemSchema = z.object({
  targetType: z.enum(['CATEGORY', 'PRODUCT', 'INGREDIENT']),
  targetId: z.number().int().min(0),
  position: z.number().int().min(0),
});

const saveSchema = z.object({
  orders: z.array(orderItemSchema).min(1).max(2000),
});

export async function getInventoryOrder(ctx) {
  const orders = await prisma.inventoryDisplayOrder.findMany({
    where: { tenantId: ctx.tenantId, userId: ctx.userId },
    select: { targetType: true, targetId: true, position: true },
    orderBy: [{ targetType: 'asc' }, { position: 'asc' }],
  });
  return { orders };
}

export async function saveInventoryOrder(ctx, raw) {
  const { orders } = saveSchema.parse(raw ?? {});
  const seen = new Set();
  for (const o of orders) {
    const k = `${o.targetType}:${o.targetId}`;
    if (seen.has(k)) throw badRequest(`Orden duplicado: ${k}`);
    seen.add(k);
  }
  await prisma.$transaction(async (tx) => {
    await tx.inventoryDisplayOrder.deleteMany({ where: { tenantId: ctx.tenantId, userId: ctx.userId } });
    await tx.inventoryDisplayOrder.createMany({
      data: orders.map((o) => ({
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        targetType: o.targetType,
        targetId: o.targetId,
        position: o.position,
      })),
    });
  });
  return { ok: true, count: orders.length };
}

export async function resetInventoryOrder(ctx) {
  await prisma.inventoryDisplayOrder.deleteMany({ where: { tenantId: ctx.tenantId, userId: ctx.userId } });
  return { ok: true };
}
