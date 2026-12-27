import { z } from 'zod';
import prisma from '@/infrastructure/db/prisma/client';
import { badRequest, notFound } from '@/core/errors';

export async function getProviderDetail(ctx, id) {
  const provider = await prisma.provider.findFirst({
    where: { id: Number(id), tenantId: ctx.tenantId },
    include: {
      ingredients: true,
      products: { include: { product: true } },
      movements: { orderBy: { createdAt: 'desc' } },
    },
  });
  if (!provider) throw notFound('Proveedor no encontrado');
  const balance = provider.movements.reduce(
    (sum, m) => sum + (m.type === 'INVOICE' ? Number(m.amount) : -Number(m.amount)),
    0
  );
  return { ...provider, balance: Math.round(balance * 100) / 100 };
}

export async function createMovement(ctx, raw) {
  const input = z
    .object({
      providerId: z.number().int().positive(),
      type: z.enum(['INVOICE', 'PAYMENT']),
      amount: z.number().positive(),
      description: z.string().max(500).nullable().optional(),
      imageUrl: z.string().max(500).nullable().optional(),
    })
    .parse(raw);
  const provider = await prisma.provider.findFirst({
    where: { id: input.providerId, tenantId: ctx.tenantId },
  });
  if (!provider) throw notFound('Proveedor no encontrado');
  return prisma.providerMovement.create({
    data: {
      tenantId: ctx.tenantId,
      providerId: provider.id,
      type: input.type,
      amount: input.amount,
      description: input.description ?? null,
      imageUrl: input.imageUrl ?? null,
    },
  });
}

export async function deleteMovement(ctx, id) {
  const movement = await prisma.providerMovement.findFirst({
    where: { id: Number(id), tenantId: ctx.tenantId },
  });
  if (!movement) throw notFound('Movimiento no encontrado');
  return prisma.providerMovement.delete({ where: { id: movement.id } });
}
