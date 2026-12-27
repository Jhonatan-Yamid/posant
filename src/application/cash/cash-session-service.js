import { z } from 'zod';
import prisma from '@/infrastructure/db/prisma/client';
import { conflict, notFound } from '@/core/errors';
import { recalculateCashSession } from '@/application/sales/sale-service';
import { roundMoney } from '@/core/sales/pricing';

export async function getCurrentSession(ctx) {
  const session = await prisma.cashRegisterSession.findFirst({
    where: { tenantId: ctx.tenantId, branchId: ctx.branchId, closedAt: null },
    orderBy: { openedAt: 'desc' },
    include: {
      openedBy: { select: { id: true, username: true } },
      sales: { where: { status: 'PAID' }, include: { payments: true } },
    },
  });
  if (!session) return null;
  return {
    ...session,
    expectedCash: roundMoney(session.expectedCash ?? session.openingCash),
    expectedCard: roundMoney(session.expectedCard ?? 0),
    expectedTrans: roundMoney(session.expectedTrans ?? 0),
  };
}

export async function openSession(ctx, raw = {}) {
  const { openingCash = 0 } = z.object({ openingCash: z.number().min(0).default(0) }).parse(raw);
  const existing = await getCurrentSession(ctx);
  if (existing) throw conflict('Ya existe una caja abierta en esta sucursal');
  return prisma.cashRegisterSession.create({
    data: {
      tenantId: ctx.tenantId,
      branchId: ctx.branchId,
      openedById: ctx.userId,
      openingCash: roundMoney(openingCash),
      expectedCash: roundMoney(openingCash),
      expectedCard: 0,
      expectedTrans: 0,
    },
  });
}

export async function closeSession(ctx, sessionId, raw) {
  const input = z
    .object({
      declaredCash: z.number().min(0),
      declaredCard: z.number().min(0).default(0),
      declaredTrans: z.number().min(0).default(0),
      notes: z.string().max(1000).nullable().optional(),
    })
    .parse(raw);

  return prisma.$transaction(async (tx) => {
    const session = await tx.cashRegisterSession.findFirst({
      where: { id: Number(sessionId), tenantId: ctx.tenantId, branchId: ctx.branchId },
    });
    if (!session) throw notFound('Sesión de caja no encontrada');
    if (session.closedAt) throw conflict('La caja ya fue cerrada');
    const recalculated = await recalculateCashSession(tx, ctx, session.id);
    const expectedCash = Number(recalculated?.expectedCash ?? session.expectedCash ?? 0);
    return tx.cashRegisterSession.update({
      where: { id: session.id },
      data: {
        declaredCash: roundMoney(input.declaredCash),
        declaredCard: roundMoney(input.declaredCard),
        declaredTrans: roundMoney(input.declaredTrans),
        differenceCash: roundMoney(input.declaredCash - expectedCash),
        notes: input.notes ?? null,
        closedAt: new Date(),
        closedById: ctx.userId,
      },
    });
  });
}

export async function listSessions(ctx, { page = 1, limit = 20 } = {}) {
  const take = Math.min(Math.max(Number(limit) || 20, 1), 100);
  const skip = (Math.max(Number(page) || 1, 1) - 1) * take;
  const where = { tenantId: ctx.tenantId, branchId: ctx.branchId };
  const [items, total] = await Promise.all([
    prisma.cashRegisterSession.findMany({
      where,
      orderBy: { openedAt: 'desc' },
      skip,
      take,
      include: { openedBy: { select: { id: true, username: true } }, closedBy: { select: { id: true, username: true } } },
    }),
    prisma.cashRegisterSession.count({ where }),
  ]);
  return { items, total };
}
