import { guard } from '@/core/tenancy/context';
import { withErrorHandling } from '@/core/errors';
import prisma from '@/infrastructure/db/prisma/client';
import { roundMoney } from '@/core/sales/pricing';

export const GET = withErrorHandling(async () => {
  const ctx = await guard('sales:totals');
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const where = {
    tenantId: ctx.tenantId,
    branchId: ctx.branchId,
    status: 'PAID',
    createdAt: { gte: start },
  };
  const [sales, count] = await Promise.all([
    prisma.sale.findMany({ where, include: { payments: true } }),
    prisma.sale.count({ where }),
  ]);
  const byMethod = sales.reduce(
    (acc, s) => {
      for (const p of s.payments) acc[p.method] = roundMoney((acc[p.method] ?? 0) + p.amount);
      return acc;
    },
    { CASH: 0, CARD: 0, TRANSFER: 0, MIXED: 0 }
  );
  return Response.json({
    count,
    total: roundMoney(sales.reduce((s, r) => s + Number(r.totalAmount), 0)),
    byMethod,
  });
});
