import { z } from 'zod';
import prisma from '@/infrastructure/db/prisma/client';
import { badRequest, notFound } from '@/core/errors';
import { adjustStockAtomic } from '@/core/inventory/stock-policy';

export const adjustSchema = z.object({
  targetType: z.enum(['PRODUCT', 'INGREDIENT']),
  targetId: z.number().int().positive(),
  delta: z.number().refine((v) => v !== 0, 'El ajuste no puede ser 0'),
  type: z.enum(['ADJUSTMENT', 'PURCHASE_IN', 'WASTE', 'RETURN']).default('ADJUSTMENT'),
  reason: z.string().max(200).optional(),
});

export async function getInventoryOverview(ctx, { q = '', lowOnly = false } = {}) {
  const term = String(q).trim();
  const contains = term ? { name: { contains: term } } : {};
  const [products, ingredients] = await Promise.all([
    prisma.product.findMany({
      where: { tenantId: ctx.tenantId, isActive: true, ...contains },
      include: { category: true, ingredients: { include: { ingredient: true } } },
      orderBy: { name: 'asc' },
    }),
    prisma.ingredient.findMany({
      where: { tenantId: ctx.tenantId, ...contains },
      orderBy: { name: 'asc' },
    }),
  ]);
  const rows = [
    ...products.map((p) => ({
      targetType: 'PRODUCT',
      id: p.id,
      name: p.name,
      stock: p.stock,
      minStock: p.minStock,
      unit: p.typeUnity ?? 'und',
      category: p.category?.name ?? 'Desconocida',
      composed: p.ingredients.length > 0,
      ingredients: p.ingredients.map((pi) => ({
        id: pi.ingredientId,
        name: pi.ingredient.name,
        quantity: pi.quantity,
        stock: pi.ingredient.stock,
        unit: pi.ingredient.typeUnity,
      })),
    })),
    ...ingredients.map((i) => ({
      targetType: 'INGREDIENT',
      id: i.id,
      name: i.name,
      stock: i.stock,
      minStock: i.minStock,
      unit: i.typeUnity,
      category: 'Ingrediente',
      composed: false,
      ingredients: [],
    })),
  ];
  return lowOnly ? rows.filter((r) => r.stock <= r.minStock) : rows;
}

export async function adjustInventory(ctx, raw) {
  const input = adjustSchema.parse(raw);
  return prisma.$transaction((tx) =>
    adjustStockAtomic(tx, ctx, {
      targetType: input.targetType,
      targetId: input.targetId,
      delta: input.delta,
      type: input.type,
      reference: input.reason ? `ADJUST:${input.reason}` : 'ADJUST:MANUAL',
    })
  );
}

export async function getMovements(ctx, { targetType, targetId, page = 1, limit = 50 } = {}) {
  const where = { tenantId: ctx.tenantId, branchId: ctx.branchId };
  if (targetType) where.targetType = targetType;
  if (targetId) where[targetType === 'INGREDIENT' ? 'ingredientId' : 'productId'] = Number(targetId);
  const take = Math.min(Math.max(Number(limit) || 50, 1), 200);
  const skip = (Math.max(Number(page) || 1, 1) - 1) * take;
  const [items, total] = await Promise.all([
    prisma.inventoryMovement.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take,
      include: { createdBy: { select: { id: true, username: true } } },
    }),
    prisma.inventoryMovement.count({ where }),
  ]);
  return { items, total, page, limit: take };
}
