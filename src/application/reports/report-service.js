import prisma from '@/infrastructure/db/prisma/client';
import { roundMoney } from '@/core/sales/pricing';
import {
  businessDayStart, businessDayEnd, businessDayKey, businessDayStartFromKey,
  addDaysToKey, movingAverage, variationPercent,
} from '@/lib/business-day';

const dayStartFromKey = (key) => businessDayStartFromKey(String(key).slice(0, 10));
const normalizeName = (s) => String(s ?? '').trim().toLowerCase();

function dayKeysBetween(start, endExclusive) {
  const keys = [];
  let key = businessDayKey(start);
  let guard = 0;
  while (businessDayStartFromKey(key) < endExclusive && guard < 400) {
    keys.push(key);
    key = addDaysToKey(key, 1);
    guard += 1;
  }
  return keys;
}

function sumPayments(sale) {
  const result = { cash: 0, card: 0, transfer: 0 };
  if (sale.payments?.length) {
    for (const p of sale.payments) {
      if (p.method === 'CASH') result.cash += Number(p.amount);
      else if (p.method === 'CARD') result.card += Number(p.amount);
      else if (p.method === 'TRANSFER') result.transfer += Number(p.amount);
    }
  } else if (sale.paymentType === 'CASH') result.cash += Number(sale.totalAmount);
  else if (sale.paymentType === 'CARD') result.card += Number(sale.totalAmount);
  else if (sale.paymentType === 'TRANSFER') result.transfer += Number(sale.totalAmount);
  return result;
}

function buildSeries(rows, keys) {
  const buckets = new Map(
    keys.map((key) => [key, { key, salesCount: 0, total: 0, cash: 0, card: 0, transfer: 0 }])
  );
  for (const s of rows) {
    const key = businessDayKey(s.createdAt);
    const current = buckets.get(key);
    if (!current) continue;
    current.salesCount += 1;
    current.total += Number(s.totalAmount);
    const amounts = sumPayments(s);
    current.cash += amounts.cash;
    current.card += amounts.card;
    current.transfer += amounts.transfer;
  }
  return [...buckets.values()].map((b) => ({
    ...b,
    total: roundMoney(b.total),
    cash: roundMoney(b.cash),
    card: roundMoney(b.card),
    transfer: roundMoney(b.transfer),
  }));
}

function buildByCategory(categories, products, rows) {
  const additionCategory = categories.find((c) => c.isAddition) ?? null;
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const productById = new Map();
  const additionById = new Map();
  const additionByName = new Map();

  const byCategory = categories.map((c) => ({
    categoryId: c.id,
    category: c.name,
    isAddition: c.isAddition,
    quantity: 0,
    revenue: 0,
    products: [],
  }));

  for (const p of products) {
    const entry = byCategory.find((c) => c.categoryId === p.categoryId);
    if (!entry) continue;
    const row = {
      id: p.id,
      name: p.name,
      quantity: 0,
      revenue: 0,
    };
    entry.products.push(row);
    productById.set(p.id, { entry, row });
    if (entry.isAddition) {
      additionById.set(p.id, { entry, row });
      additionByName.set(normalizeName(p.name), { entry, row });
    }
  }

  // Productos vendidos: snapshot de SaleProduct.unitPrice (nunca Product.price vigente).
  for (const sale of rows) {
    for (const sp of sale.products ?? []) {
      const target = productById.get(sp.productId);
      if (!target) continue;
      target.row.quantity += Number(sp.quantity);
      target.row.revenue += Number(sp.quantity) * Number(sp.unitPrice);
    }
  }

  // Adiciones vendidas: una fila por unidad en SaleProductAddition (sin duplicar con SaleProduct).
  const extraAdditions = new Map();
  for (const sale of rows) {
    for (const sp of sale.products ?? []) {
      for (const a of sp.additions ?? []) {
        const target = (a.additionId ? additionById.get(a.additionId) : null) ?? additionByName.get(normalizeName(a.name));
        if (target) {
          target.row.quantity += 1;
          target.row.revenue += Number(a.price);
        } else if (additionCategory) {
          const entry = byCategory.find((c) => c.categoryId === additionCategory.id);
          const key = normalizeName(a.name);
          const extra = extraAdditions.get(key) ?? { id: null, name: a.name, quantity: 0, revenue: 0 };
          extra.quantity += 1;
          extra.revenue += Number(a.price);
          extraAdditions.set(key, extra);
        }
      }
    }
  }
  if (additionCategory) {
    const entry = byCategory.find((c) => c.categoryId === additionCategory.id);
    for (const extra of extraAdditions.values()) entry.products.push(extra);
  }

  for (const c of byCategory) {
    c.products.sort((a, b) => a.name.localeCompare(b.name));
    c.quantity = c.products.reduce((s, p) => s + p.quantity, 0);
    c.revenue = roundMoney(c.products.reduce((s, p) => s + p.revenue, 0));
    for (const p of c.products) p.revenue = roundMoney(p.revenue);
  }
  return byCategory;
}

function buildDailyReport(series, sessions, maWindow) {
  const sessionsByDay = new Map();
  for (const s of sessions) {
    const key = businessDayKey(s.openedAt);
    if (!sessionsByDay.has(key)) sessionsByDay.set(key, []);
    sessionsByDay.get(key).push(s);
  }
  const totals = series.map((s) => s.total);
  const averages = movingAverage(totals, Number(maWindow) || 7);
  const sumField = (list, field, fallback = 0) =>
    list.reduce((acc, s) => acc + Number(s[field] ?? fallback), 0);
  const nullableSum = (list, field) =>
    list.every((s) => s[field] == null) ? null : roundMoney(sumField(list, field));

  return series.map((s, idx) => {
    const daySessions = sessionsByDay.get(s.key) ?? [];
    const last = daySessions[daySessions.length - 1] ?? null;
    return {
      date: s.key,
      totalVentas: s.total,
      promedioMovil: averages[idx] == null ? null : roundMoney(averages[idx]),
      variacionPct: (() => {
        const v = variationPercent(s.total, idx > 0 ? totals[idx - 1] : null);
        return v == null ? null : Math.round(v * 10) / 10;
      })(),
      salesCount: s.salesCount,
      cash: s.cash,
      card: s.card,
      transfer: s.transfer,
      cierre: last
        ? {
            sessionId: last.id,
            fondoInicial: roundMoney(sumField(daySessions, 'openingCash')),
            expectedCash: roundMoney(sumField(daySessions, 'expectedCash')),
            expectedCard: roundMoney(sumField(daySessions, 'expectedCard')),
            expectedTrans: roundMoney(sumField(daySessions, 'expectedTrans')),
            declaredCash: nullableSum(daySessions, 'declaredCash'),
            declaredCard: nullableSum(daySessions, 'declaredCard'),
            declaredTrans: nullableSum(daySessions, 'declaredTrans'),
            differenceCash: nullableSum(daySessions, 'differenceCash'),
            closedAt: daySessions.every((x) => x.closedAt) ? last.closedAt : null,
            notes: last.notes ?? null,
          }
        : null,
    };
  });
}

export async function getSalesReport(ctx, params = {}) {
  const mode = params.mode ?? 'daily';
  const rangeDays = [7, 14, 30, 60].includes(Number(params.rangeDays)) ? Number(params.rangeDays) : 30;
  const maWindow = [3, 7, 14].includes(Number(params.maWindow)) ? Number(params.maWindow) : 7;
  const category = params.category ? String(params.category) : '';

  const now = new Date();
  const todayKey = businessDayKey(now);
  const start = params.from
    ? dayStartFromKey(String(params.from).slice(0, 10))
    : businessDayStartFromKey(addDaysToKey(todayKey, -(rangeDays - 1)));
  const endExclusive = params.to
    ? businessDayStartFromKey(addDaysToKey(String(params.to).slice(0, 10), 1))
    : businessDayEnd(now);
  const where = {
    tenantId: ctx.tenantId,
    branchId: ctx.branchId,
    status: 'PAID',
    isStaffSale: false,
    createdAt: { gte: start, lt: endExclusive },
  };

  const [rows, categories, products, sessions] = await Promise.all([
    prisma.sale.findMany({
      where,
      include: {
        payments: true,
        products: { include: { product: { include: { category: true } }, additions: true } },
      },
    }),
    prisma.category.findMany({
      where: { tenantId: ctx.tenantId, isActive: true },
      orderBy: { name: 'asc' },
    }),
    prisma.product.findMany({
      where: { tenantId: ctx.tenantId, isActive: true },
      orderBy: { name: 'asc' },
    }),
    prisma.cashRegisterSession.findMany({
      where: {
        tenantId: ctx.tenantId,
        branchId: ctx.branchId,
        openedAt: { gte: start, lt: endExclusive },
      },
      orderBy: { openedAt: 'asc' },
    }),
  ]);

  const hasCategory = (s) =>
    (s.products ?? []).some((sp) => {
      const cat = sp.product?.category?.name;
      if (cat === category) return true;
      return (sp.additions ?? []).some((a) => a.name === category);
    });
  const filtered = category ? rows.filter(hasCategory) : rows;
  const keys = dayKeysBetween(start, endExclusive);
  const series = buildSeries(filtered, keys);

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

  return {
    mode,
    rangeDays,
    maWindow,
    from: businessDayKey(start),
    to: params.to ? String(params.to).slice(0, 10) : todayKey,
    totals: {
      ...totals,
      openingCash: roundMoney(sessions.reduce((s, x) => s + Number(x.openingCash ?? 0), 0)),
    },
    series,
    dailyReport: buildDailyReport(series, sessions, maWindow),
    byCategory: buildByCategory(categories, products, rows),
  };
}
