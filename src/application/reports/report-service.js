import prisma from '@/infrastructure/db/prisma/client';
import { roundMoney } from '@/core/sales/pricing';

function buildSeries(rows, mode) {
  const buckets = new Map();
  for (const s of rows) {
    const d = new Date(s.createdAt);
    const key =
      mode === 'monthly'
        ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
        : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const current = buckets.get(key) ?? { key, salesCount: 0, total: 0, cash: 0, card: 0, transfer: 0 };
    current.salesCount += 1;
    current.total += Number(s.totalAmount);
    for (const p of s.payments ?? []) {
      if (p.method === 'CASH') current.cash += p.amount;
      if (p.method === 'CARD') current.card += p.amount;
      if (p.method === 'TRANSFER') current.transfer += p.amount;
    }
    buckets.set(key, current);
  }
  return [...buckets.values()]
    .sort((a, b) => a.key.localeCompare(b.key))
    .map((b) => ({
      ...b,
      total: roundMoney(b.total),
      cash: roundMoney(b.cash),
      card: roundMoney(b.card),
      transfer: roundMoney(b.transfer),
    }));
}

export async function getSalesReport(ctx, { mode = 'daily', from, to, category } = {}) {
  const start = from ? new Date(from) : (() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; })();
  const end = to ? new Date(to) : (() => { const d = new Date(); d.setMonth(d.getMonth() - (mode === 'monthly' ? 12 : 1)); return d; })();
  const where = {
    tenantId: ctx.tenantId,
    branchId: ctx.branchId,
    status: 'PAID',
    createdAt: { gte: start <= end ? start : end, lte: start <= end ? end : start },
  };
  const rows = await prisma.sale.findMany({
    where,
    include: {
      payments: true,
      products: { include: { product: { select: { category: true } } } },
    },
  });
  const filtered = category
    ? rows.filter((s) => s.products.some((p) => p.product?.category === category))
    : rows;
  const series = buildSeries(filtered, mode);
  const totals = series.reduce(
    (acc, s) => ({
      salesCount: acc.salesCount + s.salesCount,
      total: roundMoney(acc.total + s.total),
      cash: roundMoney(acc.cash + s.cash),
      card: roundMoney(acc.card + s.card),
      transfer: roundMoney(acc.transfer + s.transfer),
    }),
    { salesCount: 0, total: 0, cash: 0, card: 0, transfer: 0 }
  );

  const categoryMap = new Map();
  for (const s of filtered) {
    for (const sp of s.products) {
      const cat = sp.product?.category ?? 'Desconocida';
      const current = categoryMap.get(cat) ?? { category: cat, quantity: 0, revenue: 0 };
      current.quantity += Number(sp.quantity);
      current.revenue += Number(sp.quantity) * Number(sp.unitPrice);
      categoryMap.set(cat, current);
    }
  }

  return {
    mode,
    totals,
    series,
    byCategory: [...categoryMap.values()].map((c) => ({ ...c, revenue: roundMoney(c.revenue) })),
  };
}
