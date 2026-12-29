import { z } from 'zod';
import prisma from '@/infrastructure/db/prisma/client';
import { conflict } from '@/core/errors';
import { expectedTotalsFromSales } from '@/core/cash/expected-totals';
import { roundMoney } from '@/core/sales/pricing';
import { runWithTenant } from '@/infrastructure/db/prisma/tenant-guard';
import { businessDayEnd } from '@/lib/business-day';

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

// Cierre automático del día operativo (05:00): declarado = esperado, diferencia 0.
// Sin sesión de usuario: se invoca desde cron con CRON_SECRET y reingresa a runWithTenant por sesión.
export async function closeDueSessions({ now = new Date() } = {}) {
  const open = await prisma.cashRegisterSession.findMany({
    where: { closedAt: null },
    select: { id: true, tenantId: true, branchId: true, openedAt: true },
    orderBy: { id: 'asc' },
  });
  const due = open.filter((s) => businessDayEnd(s.openedAt) <= now);
  const closed = [];

  for (const s of due) {
    const ctx = { tenantId: s.tenantId, branchId: s.branchId };
    const result = await runWithTenant(ctx, () =>
      prisma.$transaction(async (tx) => {
        const session = await tx.cashRegisterSession.findFirst({
          where: { id: s.id, tenantId: ctx.tenantId, branchId: ctx.branchId, closedAt: null },
        });
        if (!session) return null;
        const paidSales = await tx.sale.findMany({
          where: { tenantId: ctx.tenantId, branchId: ctx.branchId, cashSessionId: session.id, status: 'PAID' },
          include: { payments: true },
        });
        const { expectedCash, expectedCard, expectedTrans } = expectedTotalsFromSales(session.openingCash, paidSales);
        return tx.cashRegisterSession.update({
          where: { id: session.id, tenantId: ctx.tenantId },
          data: {
            declaredCash: expectedCash,
            declaredCard: expectedCard,
            declaredTrans: expectedTrans,
            differenceCash: 0,
            notes: 'Cierre automático 05:00',
            closedAt: businessDayEnd(session.openedAt),
            closedById: null,
          },
        });
      })
    );
    if (result) closed.push({ id: result.id, tenantId: result.tenantId, branchId: result.branchId });
  }
  return { closedCount: closed.length, sessions: closed };
}
