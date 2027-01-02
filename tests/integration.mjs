// Live end-to-end acceptance checks against a running POSANT server + MariaDB.
// Usage: node tests/integration.mjs  (requires npm run start on :3000 and seeded DB)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const BASE = process.env.POSANT_BASE_URL ?? 'http://127.0.0.1:3000';
const db = new PrismaClient();
const results = [];

async function check(name, fn) {
  try {
    await fn();
    results.push([name, 'OK']);
    console.log(`✔ ${name}`);
  } catch (error) {
    results.push([name, `FAIL: ${error.message}`]);
    console.error(`✖ ${name}\n  ${error.message}`);
  }
}

async function login(tenantSlug, identifier, password, { expectTenant = true, allowDenied = false } = {}) {
  const jar = new Map();
  const storeCookies = (res) => {
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const [pair] = c.split(';');
      const idx = pair.indexOf('=');
      if (idx > 0) jar.set(pair.slice(0, idx), pair.slice(idx + 1));
    }
  };
  const cookieHeader = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');

  const csrfRes = await fetch(`${BASE}/api/auth/csrf`);
  storeCookies(csrfRes);
  const { csrfToken } = await csrfRes.json();
  const body = new URLSearchParams({
    csrfToken, tenantSlug, identifier, password, json: 'true', callbackUrl: `${BASE}/pos`,
  });
  const res = await fetch(`${BASE}/api/auth/callback/credentials`, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: cookieHeader() },
    body,
  });
  storeCookies(res);
  const sessionRes = await fetch(`${BASE}/api/auth/session`, { headers: { cookie: cookieHeader() } });
  const session = await sessionRes.json();
  if (!allowDenied) {
    if (expectTenant) {
      assert.ok(session?.user?.tenantId, `Login failed for ${tenantSlug}/${identifier}: ${JSON.stringify(session)}`);
    } else {
      assert.ok(session?.user?.id, `Login failed for ${identifier}: ${JSON.stringify(session)}`);
    }
  }
  return {
    session,
    async api(path, { method = 'GET', body } = {}) {
      const r = await fetch(`${BASE}${path}`, {
        method,
        headers: { ...(body ? { 'content-type': 'application/json' } : {}), cookie: cookieHeader() },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      let json = null;
      try { json = await r.json(); } catch {}
      return { status: r.status, body: json };
    },
  };
}

async function apiAnonymous(path, { method = 'GET', body } = {}) {
  const r = await fetch(`${BASE}${path}`, {
    method,
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  let json = null;
  try { json = await r.json(); } catch {}
  return { status: r.status, body: json };
}

// Make the live check repeatable: clear transactional test data and restore seed stock.
await db.salePayment.deleteMany();
await db.saleProductAddition.deleteMany();
await db.saleProduct.deleteMany();
await db.inventoryMovement.deleteMany();
await db.sale.deleteMany();
const seedIngredientStocks = {
  'Pan brioche': 40, 'Carne de res': 30, 'Queso cheddar': 35,
  'Lechuga': 25, 'Tomate': 25, 'Limón': 60, 'Panela': 50,
};
for (const [name, stock] of Object.entries(seedIngredientStocks)) {
  await db.ingredient.updateMany({ where: { name }, data: { stock } });
}
const seedProductStocks = {
  'Cerveza Nacional': 24, 'Papas fritas': 20,
  'Queso extra': 50, 'Carne extra': 30, 'Tocino': 30,
};
for (const [name, stock] of Object.entries(seedProductStocks)) {
  await db.product.updateMany({ where: { name }, data: { stock } });
}

const tenant = await db.tenant.findUniqueOrThrow({ where: { slug: 'hierba-mala' } });
const pan = await db.ingredient.findFirstOrThrow({ where: { tenantId: tenant.id, name: 'Pan brioche' } });
const burger = await db.product.findFirstOrThrow({ where: { tenantId: tenant.id, name: 'Hamburguesa Clásica' } });
const beer = await db.product.findFirstOrThrow({ where: { tenantId: tenant.id, name: 'Cerveza Nacional' } });

// Cada día operativo arranca sin sesión: se cierran las sesiones abiertas previas para probar la apertura obligatoria.
await db.cashRegisterSession.updateMany({
  where: { closedAt: null },
  data: {
    closedAt: new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate(), 5, 0, 0),
    declaredCash: 100000,
    declaredCard: 0,
    declaredTrans: 0,
    differenceCash: 0,
    notes: 'Cierre automático 05:00',
  },
});

const worker = await login('hierba-mala', 'worker@posant.demo', 'worker123');
const admin = await login('hierba-mala', 'admin@posant.demo', 'admin123');

await check('SPEC-0006: sin caja abierta no se vende; WORKER abre; sin botón/historial de cierre', async () => {
  const none = await admin.api('/api/cash-sessions');
  assert.equal(none.status, 200, JSON.stringify(none.body));
  assert.equal(none.body.item, null);

  const blocked = await admin.api('/api/sales', { method: 'POST', body: {
    items: [{ productId: beer.id, quantity: 1 }], table: '4', payNow: true, paymentType: 'CASH',
  } });
  assert.equal(blocked.status, 409, JSON.stringify(blocked.body));
  assert.match(blocked.body?.error?.message ?? '', /abrir caja/i);

  const opened = await worker.api('/api/cash-sessions', { method: 'POST', body: { openingCash: 100000 } });
  assert.equal(opened.status, 201, JSON.stringify(opened.body));
  assert.equal(opened.body.item.openingCash, 100000);
  assert.equal(opened.body.item.closedAt, null);

  const duplicate = await admin.api('/api/cash-sessions', { method: 'POST', body: { openingCash: 50000 } });
  assert.equal(duplicate.status, 409, JSON.stringify(duplicate.body));

  const manualClose = await admin.api(`/api/cash-sessions/${opened.body.item.id}/close`, {
    method: 'POST', body: { declaredCash: 100000 },
  });
  assert.equal(manualClose.status, 404, JSON.stringify(manualClose.body));
  const cashPage = await fetch(`${BASE}/cash`);
  assert.equal(cashPage.status, 404);
});

await check('WORKER POST /api/products y /api/categories → 403', async () => {
  const res = await worker.api('/api/products', { method: 'POST', body: {
    name: 'Producto prohibido', price: 1000, stock: 1,
  } });
  assert.equal(res.status, 403, JSON.stringify(res.body));
  const cat = await worker.api('/api/categories', { method: 'POST', body: { name: 'Prohibida' } });
  assert.equal(cat.status, 403, JSON.stringify(cat.body));
  assert.equal((await worker.api('/api/categories')).status, 403);
});

await check('WORKER descuento en venta → 403', async () => {
  const res = await worker.api('/api/sales', { method: 'POST', body: {
    items: [{ productId: beer.id, quantity: 1 }], table: '4', discountPercent: 10, payNow: true,
  } });
  assert.equal(res.status, 403, JSON.stringify(res.body));
});

await check('WORKER crea venta con unitPrice del catálogo (POS) pero no con precio alterado', async () => {
  const menuCat = await db.category.findFirstOrThrow({ where: { tenantId: tenant.id, isInventory: false } });
  const product = await admin.api('/api/products', { method: 'POST', body: {
    name: 'POS WORKER price', price: 4500, stock: 5, hasDirectStock: true, categoryId: menuCat.id,
  } });
  assert.equal(product.status, 201, JSON.stringify(product.body));
  const productId = product.body.item.id;
  let saleId = null;
  try {
    const ok = await worker.api('/api/sales', { method: 'POST', body: {
      items: [{ productId, quantity: 1, unitPrice: product.body.item.price }],
      table: '4', payNow: true, paymentType: 'CASH',
    } });
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    saleId = ok.body.sale.id;
    assert.equal(ok.body.sale.products[0].unitPrice, 4500);
    const denied = await worker.api('/api/sales', { method: 'POST', body: {
      items: [{ productId, quantity: 1, unitPrice: 1000 }],
      table: '4', payNow: true, paymentType: 'CASH',
    } });
    assert.equal(denied.status, 403, JSON.stringify(denied.body));
  } finally {
    if (saleId) {
      await db.salePayment.deleteMany({ where: { saleId } });
      await db.saleProductAddition.deleteMany({ where: { saleProduct: { saleId } } });
      await db.saleProduct.deleteMany({ where: { saleId } });
      await db.sale.delete({ where: { id: saleId } }).catch(() => {});
    }
    await db.inventoryMovement.deleteMany({ where: { productId } });
    await db.product.delete({ where: { id: productId } }).catch(() => {});
  }
});

await check('WORKER anular venta → 403', async () => {
  const res = await worker.api('/api/sales/1', { method: 'DELETE', body: { reason: 'test' } });
  assert.equal(res.status, 403, JSON.stringify(res.body));
});

await check('Receta hamburguesa x2 revierte todo si falta pan (BLOCK)', async () => {
  const beforeSales = await db.sale.count({ where: { tenantId: tenant.id } });
  await db.ingredient.update({ where: { id: pan.id }, data: { stock: 1 } });
  try {
    const res = await admin.api('/api/sales', { method: 'POST', body: {
      items: [{ productId: burger.id, quantity: 2 }], table: '4', payNow: true, paymentType: 'CASH',
    } });
    assert.equal(res.status, 409, JSON.stringify(res.body));
    assert.match(res.body?.error?.message ?? '', /Pan brioche/);
    assert.equal((await db.ingredient.findUniqueOrThrow({ where: { id: pan.id } })).stock, 1);
    assert.equal(await db.sale.count({ where: { tenantId: tenant.id } }), beforeSales);
  } finally {
    await db.ingredient.update({ where: { id: pan.id }, data: { stock: 40 } });
  }
});

await check('Cerveza sin receta descuenta 2 unidades de Product.stock', async () => {
  const before = beer.stock;
  const res = await admin.api('/api/sales', { method: 'POST', body: {
    items: [{ productId: beer.id, quantity: 2 }], table: '4', payNow: true, paymentType: 'CASH', cashReceived: 20000,
  } });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.sale.changeAmount, 7000);
  const after = await db.product.findUniqueOrThrow({ where: { id: beer.id } });
  assert.equal(after.stock, before - 2);
  const movement = await db.inventoryMovement.findFirstOrThrow({
    where: { tenantId: tenant.id, saleId: res.body.sale.id, targetType: 'PRODUCT', productId: beer.id },
  });
  assert.equal(movement.delta, -2);
  assert.equal(movement.type, 'SALE_DEDUCTION');
});

let changeSaleId;
let beforeIngredients;
await check('$50.000 efectivo sobre $38.500 → changeAmount = 11500', async () => {
  const before = await db.ingredient.findMany({ where: { tenantId: tenant.id } });
  beforeIngredients = before;
  const res = await admin.api('/api/sales', { method: 'POST', body: {
    items: [{ productId: burger.id, quantity: 2, additions: [{ name: 'Extra queso', price: 750 }] }],
    table: '4', payNow: true, paymentType: 'CASH', cashReceived: 50000,
  } });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.sale.subtotal, 38500);
  assert.equal(res.body.sale.totalAmount, 38500);
  assert.equal(res.body.sale.cashReceived, 50000);
  assert.equal(res.body.sale.changeAmount, 11500);
  assert.equal(res.body.sale.products[0].unitPrice, 18500);
  changeSaleId = res.body.sale.id;

  const after = await db.ingredient.findMany({ where: { tenantId: tenant.id } });
  const beforeMap = new Map(before.map((i) => [i.id, i.stock]));
  for (const i of after) {
    const diff = beforeMap.get(i.id) - i.stock;
    assert.ok(diff >= 0, `Stock de ${i.name} aumentó inesperadamente`);
  }
  assert.equal(beforeMap.get(pan.id) - after.find((i) => i.id === pan.id).stock, 4);
});

await check('Anulación ADMIN repone stock con SALE_REVERSAL / VOID_SALE:<id>', async () => {
  assert.ok(changeSaleId, 'La venta de $38.500 debe existir');
  const before = beforeIngredients;
  const res = await admin.api(`/api/sales/${changeSaleId}`, { method: 'DELETE', body: { reason: 'Prueba de anulación' } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.item.status, 'VOIDED');

  const after = await db.ingredient.findMany({ where: { tenantId: tenant.id } });
  const beforeMap = new Map(before.map((i) => [i.id, i.stock]));
  for (const i of after) assert.equal(i.stock, beforeMap.get(i.id), `Stock de ${i.name} no repuesto`);

  const movement = await db.inventoryMovement.findFirst({
    where: { tenantId: tenant.id, saleId: changeSaleId, type: 'SALE_REVERSAL' },
  });
  assert.ok(movement, 'Falta movimiento SALE_REVERSAL');
  assert.equal(movement.reference, `VOID_SALE:${changeSaleId}`);
});

await check('SPEC-0003: venta con orderType MIXED persiste y se edita', async () => {
  const res = await admin.api('/api/sales', { method: 'POST', body: {
    items: [{ productId: beer.id, quantity: 3 }],
    table: '5',
    orderType: 'MIXED',
    payNow: true,
    paymentType: 'CASH',
    cashReceived: 30000,
  } });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.sale.orderType, 'MIXED');
  const stored = await db.sale.findUniqueOrThrow({ where: { id: res.body.sale.id } });
  assert.equal(stored.orderType, 'MIXED');
  const patched = await admin.api(`/api/sales/${res.body.sale.id}`, { method: 'PATCH', body: {
    items: [{ productId: beer.id, quantity: 3 }],
    orderType: 'TAKEAWAY',
  } });
  assert.equal(patched.status, 200, JSON.stringify(patched.body));
  assert.equal(patched.body.sale?.orderType ?? patched.body.item?.orderType, 'TAKEAWAY');
  assert.equal((await db.sale.findUniqueOrThrow({ where: { id: res.body.sale.id } })).orderType, 'TAKEAWAY');
});

await check('SPEC-0004: unidades del mismo producto con adiciones y observación independientes', async () => {
  const queso = await db.product.findFirstOrThrow({ where: { tenantId: tenant.id, name: 'Queso extra' } });
  const tocino = await db.product.findFirstOrThrow({ where: { tenantId: tenant.id, name: 'Tocino' } });
  const panBefore = (await db.ingredient.findUniqueOrThrow({ where: { id: pan.id } })).stock;
  const res = await admin.api('/api/sales', { method: 'POST', body: {
    items: [
      { productId: burger.id, quantity: 1, additions: [{ additionId: queso.id, name: queso.name, price: queso.price }], observation: 'sin cebolla' },
      { productId: burger.id, quantity: 1, additions: [{ additionId: tocino.id, name: tocino.name, price: tocino.price }], observation: 'bien cocida' },
      { productId: burger.id, quantity: 1 },
    ],
    table: '5',
    orderType: 'MIXED',
    payNow: true,
    paymentType: 'CASH',
    cashReceived: 100000,
  } });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const lines = await db.saleProduct.findMany({
    where: { saleId: res.body.sale.id, productId: burger.id },
    include: { additions: true },
    orderBy: { id: 'asc' },
  });
  assert.equal(lines.length, 3);
  assert.deepEqual(lines.map((l) => l.quantity), [1, 1, 1]);
  assert.deepEqual(lines.map((l) => l.observation), ['sin cebolla', 'bien cocida', null]);
  assert.deepEqual(lines.map((l) => l.additions.map((a) => a.name)), [['Queso extra'], ['Tocino'], []]);
  const panAfter = await db.ingredient.findUniqueOrThrow({ where: { id: pan.id } });
  assert.equal(panAfter.stock, panBefore - 6); // 2 panes por hamburguesa × 3 unidades
});

await check('SPEC-0006: reportes con focos/métodos separados, mapa completo con ceros y Ventas Diarias', async () => {
  const res = await admin.api('/api/reports?rangeDays=7&maWindow=3');
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const r = res.body;
  assert.equal(typeof r.totals.openingCash, 'number');
  assert.equal(typeof r.totals.cash, 'number');
  assert.equal(typeof r.totals.card, 'number');
  assert.equal(typeof r.totals.transfer, 'number');

  const cats = await admin.api('/api/categories');
  const prods = await admin.api('/api/products');
  assert.equal(cats.status, 200);
  assert.equal(prods.status, 200);
  assert.ok(r.byCategory.length >= cats.body.items.filter((c) => c.isActive).length);
  assert.ok(r.byCategory.some((c) => c.isAddition === true), 'Debe aparecer la categoría Adiciones');
  assert.ok(r.byCategory.some((c) => c.products.some((p) => p.quantity === 0 && p.revenue === 0)),
    'Deben aparecer productos con 0 ventas');
  const additions = r.byCategory.find((c) => c.isAddition === true);
  assert.ok(additions.products.some((p) => p.name === 'Queso extra'));
  assert.ok(additions.revenue > 0, 'Las adiciones vendidas deben contabilizarse en su categoría');

  assert.equal(r.dailyReport.length, 7);
  assert.ok(r.dailyReport.every((d) => typeof d.totalVentas === 'number' && 'promedioMovil' in d && 'variacionPct' in d));
  assert.equal(r.dailyReport[0].promedioMovil, null);
  assert.ok(r.dailyReport[2].promedioMovil != null);
  const withSession = r.dailyReport.find((d) => d.cierre);
  assert.ok(withSession, 'Debe haber cierre del día con fondo inicial');
  assert.ok(withSession.cierre.fondoInicial > 0);
  const dailyFondos = r.dailyReport.reduce((s, d) => s + (d.cierre?.fondoInicial ?? 0), 0);
  assert.equal(Math.round(dailyFondos), Math.round(r.totals.openingCash));
});

await check('SPEC-0007: /api/sales y /api/sales/today por día operativo 05:00–05:00 en APP_TIMEZONE', async () => {
  assert.equal((await worker.api('/api/sales/today')).status, 403);
  assert.equal((await admin.api('/api/sales/today?date=2026-02-31')).status, 400);
  assert.equal((await admin.api('/api/sales/today?date=invalida')).status, 400);
  assert.equal((await admin.api('/api/sales?date=invalida')).status, 400);

  const adminUser = await db.user.findFirstOrThrow({ where: { tenantId: tenant.id, email: 'admin@posant.demo' } });
  const branchId = adminUser.defaultBranchId;
  assert.ok(branchId, 'Admin debe tener defaultBranchId');

  // Día operativo 2026-11-15 en America/Bogota (UTC-5): [2026-11-15T10:00:00Z, 2026-11-16T10:00:00Z)
  const fixtures = [
    { iso: '2026-11-15T10:00:00.000Z', total: 10000, method: 'CASH' },   // 05:00:00 exactas -> dentro
    { iso: '2026-11-16T09:59:59.000Z', total: 20000, method: 'CARD' },   // 04:59:59 -> dentro
    { iso: '2026-11-15T09:59:59.000Z', total: 40000, method: 'CASH' },   // 04:59:59 del inicio -> día previo
    { iso: '2026-11-16T10:00:00.000Z', total: 80000, method: 'TRANSFER' }, // 05:00:00 siguiente -> fuera
  ];
  const created = [];
  try {
    for (const f of fixtures) {
      const s = await db.sale.create({
        data: {
          tenantId: tenant.id,
          branchId,
          userId: adminUser.id,
          status: 'PAID',
          subtotal: f.total,
          totalAmount: f.total,
          paymentType: f.method,
          createdAt: new Date(f.iso),
        },
      });
      await db.salePayment.create({
        data: { tenantId: tenant.id, saleId: s.id, method: f.method, amount: f.total },
      });
      created.push(s);
    }
    const [sStart, sMorning, sPrevEdge, sNextEdge] = created;

    const list = await admin.api('/api/sales?date=2026-11-15&limit=200');
    assert.equal(list.status, 200, JSON.stringify(list.body));
    const listIds = new Set(list.body.items.map((s) => s.id));
    assert.ok(listIds.has(sStart.id), 'La venta a las 05:00:00 exactas entra en el día');
    assert.ok(listIds.has(sMorning.id), 'La venta a las 04:59:59 entra en el día anterior');
    assert.ok(!listIds.has(sPrevEdge.id), 'La venta anterior a las 05:00 pertenece al día anterior');
    assert.ok(!listIds.has(sNextEdge.id), 'La venta a las 05:00:00 del día siguiente queda fuera');

    const totals = await admin.api('/api/sales/today?date=2026-11-15');
    assert.equal(totals.status, 200, JSON.stringify(totals.body));
    assert.equal(typeof totals.body.total, 'number');
    assert.equal(typeof totals.body.byMethod.CASH, 'number');
    // Verificar que las 2 ventas fixture dentro del rango están incluidas y sumadas como números
    assert.ok(totals.body.total >= 30000);
    assert.ok(totals.body.byMethod.CARD >= 20000);

    // Sin otras ventas en 2026-06-10: rango exacto aislado con 1 fixture
    const isolated = await db.sale.create({
      data: {
        tenantId: tenant.id, branchId, userId: adminUser.id, status: 'PAID',
        subtotal: 12345, totalAmount: 12345, paymentType: 'CARD',
        createdAt: new Date('2026-06-11T06:00:00.000Z'), // 01:00 Bogota del 2026-06-11 -> día operativo 2026-06-10
      },
    });
    await db.salePayment.create({
      data: { tenantId: tenant.id, saleId: isolated.id, method: 'CARD', amount: 12345 },
    });
    created.push(isolated);
    const isoTotals = await admin.api('/api/sales/today?date=2026-06-10');
    assert.equal(isoTotals.status, 200, JSON.stringify(isoTotals.body));
    assert.equal(isoTotals.body.count, 1);
    assert.equal(isoTotals.body.total, 12345);
    assert.deepEqual(isoTotals.body.byMethod, { CASH: 0, CARD: 12345, TRANSFER: 0, MIXED: 0 });
    const isoList = await admin.api('/api/sales?date=2026-06-10&limit=200');
    assert.deepEqual(isoList.body.items.map((s) => s.id), [isolated.id]);

    const tz = process.env.APP_TIMEZONE || 'America/Bogota';
    const parts = {};
    for (const p of new Intl.DateTimeFormat('en-US', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date())) {
      if (p.type !== 'literal') parts[p.type] = p.value;
    }
    const localDate = `${parts.year}-${parts.month}-${parts.day}`;
    let currentKey = localDate;
    if (Number(parts.hour) < 5) {
      const prev = new Date(`${localDate}T12:00:00.000Z`);
      prev.setUTCDate(prev.getUTCDate() - 1);
      currentKey = prev.toISOString().slice(0, 10);
    }
    const implicitToday = await admin.api('/api/sales/today');
    const explicitToday = await admin.api(`/api/sales/today?date=${currentKey}`);
    assert.equal(implicitToday.status, 200);
    assert.deepEqual(implicitToday.body, explicitToday.body);

    const prevDayList = await admin.api('/api/sales?date=2026-11-14&limit=200');
    assert.ok(prevDayList.body.items.some((s) => s.id === sPrevEdge.id), 'La madrugada cae en el día operativo previo');
    assert.ok(!prevDayList.body.items.some((s) => s.id === sMorning.id));
  } finally {
    const ids = created.map((s) => s.id);
    await db.salePayment.deleteMany({ where: { saleId: { in: ids } } });
    await db.sale.deleteMany({ where: { id: { in: ids } } });
  }
});

await check('SPEC-0008: mesa obligatoria, Para llevar con prefijo impreso y Domicilio sin mesa', async () => {
  const base = { items: [{ productId: beer.id, quantity: 1 }] };
  const missingDineIn = await admin.api('/api/sales', { method: 'POST', body: { ...base, orderType: 'DINE_IN' } });
  assert.equal(missingDineIn.status, 400, JSON.stringify(missingDineIn.body));
  assert.match(missingDineIn.body?.error?.message ?? '', /mesa/i);
  const missingMixed = await admin.api('/api/sales', { method: 'POST', body: { ...base, orderType: 'MIXED' } });
  assert.equal(missingMixed.status, 400, JSON.stringify(missingMixed.body));

  const takeaway = await admin.api('/api/sales', { method: 'POST', body: {
    ...base, orderType: 'TAKEAWAY', table: 'señor chaqueta roja', generalObservation: 'Sin hielo',
  } });
  assert.equal(takeaway.status, 201, JSON.stringify(takeaway.body));
  assert.equal(takeaway.body.sale.table, 'Para llevar señor chaqueta roja');
  const stored = await db.sale.findUniqueOrThrow({ where: { id: takeaway.body.sale.id } });
  assert.equal(stored.table, 'Para llevar señor chaqueta roja');
  const ticket = await admin.api(`/api/sales/${takeaway.body.sale.id}/ticket`);
  assert.equal(ticket.status, 200, JSON.stringify(ticket.body));
  assert.match(ticket.body.text, /Para llevar señor chaqueta roja/);

  const delivery = await admin.api('/api/sales', { method: 'POST', body: {
    ...base, orderType: 'DELIVERY', deliveryAddress: 'Calle 10 # 20-30', table: '4',
  } });
  assert.equal(delivery.status, 201, JSON.stringify(delivery.body));
  assert.equal(delivery.body.sale.table, '');
});

await check('SPEC-0008: descuento decidido al cobrar (WORKER 403) y pago mixto con suma exacta', async () => {
  const created = await admin.api('/api/sales', { method: 'POST', body: {
    items: [{ productId: beer.id, quantity: 2 }], table: '7', orderType: 'DINE_IN',
  } });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const sale = created.body.sale;
  assert.equal(sale.discountPercent, 0, 'Al guardar la comanda no se aplica descuento');
  assert.equal(sale.totalAmount, 2 * Number(beer.price));

  const workerDiscount = await worker.api(`/api/sales/${sale.id}/pay`, {
    method: 'POST', body: { paymentType: 'CASH', discountPercent: 10, cashReceived: 20000 },
  });
  assert.equal(workerDiscount.status, 403, JSON.stringify(workerDiscount.body));

  const badMixed = await admin.api(`/api/sales/${sale.id}/pay`, {
    method: 'POST', body: { paymentType: 'MIXED', discountPercent: 10,
      payments: [{ method: 'CASH', amount: 5000 }, { method: 'TRANSFER', amount: 5000 }],
    },
  });
  assert.equal(badMixed.status, 400, JSON.stringify(badMixed.body));

  const expectedTotal = Math.round(2 * Number(beer.price) * 0.9);
  const cash = 4000;
  const transfer = expectedTotal - cash;
  const paid = await admin.api(`/api/sales/${sale.id}/pay`, {
    method: 'POST', body: { paymentType: 'MIXED', discountPercent: 10,
      payments: [
        { method: 'CASH', amount: cash },
        { method: 'TRANSFER', amount: transfer },
      ],
    },
  });
  assert.equal(paid.status, 200, JSON.stringify(paid.body));
  assert.equal(paid.body.item.status, 'PAID');
  assert.equal(paid.body.item.discountPercent, 10);
  assert.equal(paid.body.item.totalAmount, expectedTotal);
  const payments = await db.salePayment.findMany({ where: { saleId: sale.id } });
  assert.deepEqual(
    payments.map((p) => [p.method, p.amount]).sort((a, b) => a[0].localeCompare(b[0])),
    [['CASH', cash], ['TRANSFER', transfer]]
  );
});

await check('Aislamiento entre tenants (fruver-demo no ve datos de hierba-mala)', async () => {
  const fruver = await login('fruver-demo', 'admin@posant.demo', 'fruver123');
  assert.notEqual(fruver.session.user.tenantId, tenant.id);
  const products = await fruver.api('/api/products');
  assert.equal(products.status, 200, JSON.stringify(products.body));
  const items = products.body?.items ?? [];
  assert.ok(!items.some((p) => p.name === 'Hamburguesa Clásica'));
  const sales = await fruver.api('/api/sales');
  assert.equal(sales.status, 200);
  assert.ok(!(sales.body?.items ?? []).some((s) => s.id === changeSaleId));
});

await check('SPEC-0002: catálogo expone category e isAddition desde Category', async () => {
  const res = await worker.api('/api/catalog/search');
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const items = res.body.items ?? [];
  assert.ok(items.length > 0);
  assert.ok(items.every((p) => typeof p.category === 'string' && typeof p.isAddition === 'boolean'));
  assert.ok(items.some((p) => p.isAddition === true), 'Debe existir al menos una categoría de adición');
  assert.ok(items.some((p) => p.isAddition === false), 'Deben existir productos normales');
  const byCategory = await admin.api('/api/products?q=Hamburguesas');
  assert.equal(byCategory.status, 200, JSON.stringify(byCategory.body));
  assert.ok((byCategory.body.items ?? []).some((p) => p.name === 'Hamburguesa Clásica' && p.category === 'Hamburguesas'));
  assert.equal((await admin.api('/api/catalog/search?q=7701000000011')).status, 200);
});

await check('SPEC-0002: CRUD de categorías (normalización, 409 duplicado, FK, borrado protegido)', async () => {
  const otherTenant = await db.tenant.findUniqueOrThrow({ where: { slug: 'fruver-demo' } });
  const otherCategory = await db.category.findFirstOrThrow({ where: { tenantId: otherTenant.id } });
  const created = await admin.api('/api/categories', { method: 'POST', body: { name: '  Postres  ', isAddition: false } });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.item.name, 'Postres');
  assert.equal(created.body.item.tenantId, tenant.id);
  const catId = created.body.item.id;

  const duplicate = await admin.api('/api/categories', { method: 'POST', body: { name: 'postres' } });
  assert.equal(duplicate.status, 409, JSON.stringify(duplicate.body));
  const rename = await admin.api(`/api/categories/${catId}`, { method: 'PATCH', body: { name: 'Postres fríos' } });
  assert.equal(rename.status, 200, JSON.stringify(rename.body));
  assert.equal(rename.body.item.name, 'Postres fríos');

  const product = await admin.api('/api/products', { method: 'POST', body: {
    name: 'Brownie de prueba', price: 5000, stock: 10, hasDirectStock: true, categoryId: catId,
  } });
  assert.equal(product.status, 201, JSON.stringify(product.body));
  assert.equal(product.body.item.category, 'Postres fríos');

  const renameAgain = await admin.api(`/api/categories/${catId}`, { method: 'PATCH', body: { name: 'Postres fríos x2' } });
  assert.equal(renameAgain.status, 200, JSON.stringify(renameAgain.body));
  const afterRename = await admin.api(`/api/products/${product.body.item.id}`);
  assert.equal(afterRename.body.item.category, 'Postres fríos x2', 'Renombrar categoría actualiza la FK de todos sus productos');

  const blockedDelete = await admin.api(`/api/categories/${catId}`, { method: 'DELETE' });
  assert.equal(blockedDelete.status, 409, JSON.stringify(blockedDelete.body));
  const foreignCategory = await admin.api('/api/products', { method: 'POST', body: {
    name: 'Producto ajeno', price: 1000, categoryId: otherCategory.id,
  } });
  assert.equal(foreignCategory.status, 400, JSON.stringify(foreignCategory.body));
  const freeText = await admin.api('/api/products', { method: 'POST', body: {
    name: 'Producto texto libre', price: 1000, category: 'Inventada',
  } });
  assert.equal(freeText.status, 400, JSON.stringify(freeText.body));

  await db.saleProduct.deleteMany({ where: { productId: product.body.item.id } });
  await db.product.delete({ where: { id: product.body.item.id } });
  const deleted = await admin.api(`/api/categories/${catId}`, { method: 'DELETE' });
  assert.equal(deleted.status, 200, JSON.stringify(deleted.body));
  assert.equal((await admin.api('/api/sales')).status, 200);
  assert.equal((await admin.api('/api/reports')).status, 200);
  assert.equal((await admin.api('/api/inventory')).status, 200);
  assert.equal((await admin.api('/api/price-drafts')).status, 200);
});

await check('SPEC-0010: /api/inventory-categories filtra isInventory, ADMIN y evita duplicados', async () => {
  assert.equal((await worker.api('/api/inventory-categories')).status, 403);
  assert.equal((await worker.api('/api/inventory-categories', {
    method: 'POST', body: { name: 'Prohibida' },
  })).status, 403);

  const list = await admin.api('/api/inventory-categories?limit=200');
  assert.equal(list.status, 200, JSON.stringify(list.body));
  assert.ok(list.body.items.length > 0);
  assert.ok(list.body.items.every((c) => c.isInventory === true));
  assert.ok(['Verduras', 'D1', 'Distribuidora', 'Cervecería'].every((n) =>
    list.body.items.some((c) => c.name === n)));

  const created = await admin.api('/api/inventory-categories', { method: 'POST', body: { name: '  Prueba Inv  ' } });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.item.name, 'Prueba Inv');
  assert.equal(created.body.item.isInventory, true);
  const catId = created.body.item.id;

  const duplicate = await admin.api('/api/inventory-categories', { method: 'POST', body: { name: 'Prueba Inv' } });
  assert.equal(duplicate.status, 409, JSON.stringify(duplicate.body));
  const renamed = await admin.api(`/api/inventory-categories/${catId}`, {
    method: 'PATCH', body: { name: 'Prueba Inv 2' },
  });
  assert.equal(renamed.status, 200, JSON.stringify(renamed.body));
  assert.equal(renamed.body.item.isInventory, true);
  const deleted = await admin.api(`/api/inventory-categories/${catId}`, { method: 'DELETE' });
  assert.equal(deleted.status, 200, JSON.stringify(deleted.body));
});

let spec10IngredientId = null;
let spec10ProductId = null;

await check('SPEC-0010: ingredientes con categoría y origen ligado a proveedor', async () => {
  const providers = await admin.api('/api/providers');
  assert.equal(providers.status, 200, JSON.stringify(providers.body));
  const provider = providers.body.items[0];
  const invCats = (await admin.api('/api/inventory-categories?limit=200')).body.items;
  const verduras = invCats.find((c) => c.name === 'Verduras');
  const menuCat = (await admin.api('/api/categories?limit=200')).body.items.find((c) => !c.isInventory);

  const created = await admin.api('/api/ingredients', {
    method: 'POST',
    body: { name: 'Aguacate SPEC-0010', categoryId: verduras.id, providerId: provider.id, typeUnity: 'kg', stock: 0 },
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.item.origin, provider.name, 'origin se deriva del proveedor, no de texto libre');
  assert.equal(created.body.item.category, 'Verduras');
  assert.equal(created.body.item.typeUnity, 'kg');
  spec10IngredientId = created.body.item.id;

  const detail = await admin.api(`/api/providers/${provider.id}/detail`);
  assert.equal(detail.status, 200, JSON.stringify(detail.body));
  assert.ok(detail.body.item.ingredients.some((i) =>
    i.id === spec10IngredientId && i.category?.name === 'Verduras'), 'El insumo aparece en el detalle del proveedor');

  const badCategory = await admin.api('/api/ingredients', {
    method: 'POST',
    body: { name: 'Sin categoría inv', categoryId: menuCat.id, providerId: provider.id },
  });
  assert.equal(badCategory.status, 400, JSON.stringify(badCategory.body));
  const noProvider = await admin.api('/api/ingredients', {
    method: 'POST', body: { name: 'Sin proveedor', categoryId: verduras.id },
  });
  assert.equal(noProvider.status, 400, JSON.stringify(noProvider.body));
});

await check('SPEC-0010: compuestos ocultos del inventario y categoría de inventario en directos', async () => {
  const overview = await admin.api('/api/inventory');
  assert.equal(overview.status, 200, JSON.stringify(overview.body));
  assert.ok(Array.isArray(overview.body.categories) && overview.body.categories.length > 0);
  assert.ok(!overview.body.items.some((i) => i.name === 'Hamburguesa Clásica'), 'Los compuestos no aparecen');
  assert.ok(overview.body.items.some((i) => i.name === 'Cerveza Nacional' && i.category === 'Cervecería' && i.unit === 'und'));
  assert.ok(overview.body.items.some((i) => i.name === 'Lechuga' && i.category === 'Verduras' && i.providerName));

  const pan = await db.ingredient.findFirstOrThrow({ where: { tenantId: tenant.id, name: 'Pan brioche' } });
  const menuCat = (await admin.api('/api/categories?limit=200')).body.items.find((c) => !c.isInventory);
  const cerveceria = (await admin.api('/api/inventory-categories?limit=200')).body.items.find((c) => c.name === 'Cervecería');

  const composed = await admin.api('/api/products', {
    method: 'POST',
    body: { name: 'Compuesto SPEC-0010', price: 1000, stock: 5, categoryId: menuCat.id,
      ingredients: [{ ingredientId: pan.id, quantity: 1 }] },
  });
  assert.equal(composed.status, 400, JSON.stringify(composed.body));
  assert.match(composed.body?.error?.message ?? '', /receta/i);

  const direct = await admin.api('/api/products', {
    method: 'POST',
    body: { name: 'Directo SPEC-0010', price: 6000, stock: 3, hasDirectStock: true, categoryId: menuCat.id,
      inventoryCategoryId: cerveceria.id, typeUnity: 'botella' },
  });
  assert.equal(direct.status, 201, JSON.stringify(direct.body));
  assert.equal(direct.body.item.inventoryCategory.name, 'Cervecería');
  spec10ProductId = direct.body.item.id;

  const composedAdjust = await admin.api('/api/inventory/adjust', {
    method: 'POST', body: { targetType: 'PRODUCT', targetId: burger.id, delta: 1 },
  });
  assert.equal(composedAdjust.status, 400, JSON.stringify(composedAdjust.body));
});

await check('SPEC-0010: bulk-adjust atómico con cantidades absolutas y log de kardex', async () => {
  const beforeBeer = (await db.product.findUniqueOrThrow({ where: { id: beer.id } })).stock;
  const bulk = await admin.api('/api/inventory/bulk-adjust', {
    method: 'POST',
    body: {
      items: [
        { targetType: 'INGREDIENT', targetId: spec10IngredientId, stock: '2,5' },
        { targetType: 'PRODUCT', targetId: beer.id, stock: '0' },
        { targetType: 'PRODUCT', targetId: spec10ProductId, stock: '2.5' },
      ],
      reason: 'Conteo SPEC-0010',
    },
  });
  assert.equal(bulk.status, 200, JSON.stringify(bulk.body));
  assert.equal(bulk.body.updatedCount, 3);
  assert.equal((await db.ingredient.findUniqueOrThrow({ where: { id: spec10IngredientId } })).stock, 2.5);
  assert.equal((await db.product.findUniqueOrThrow({ where: { id: beer.id } })).stock, 0);
  assert.equal((await db.product.findUniqueOrThrow({ where: { id: spec10ProductId } })).stock, 2.5);

  const movement = bulk.body.movements[0];
  const detail = await admin.api(`/api/inventory/movements/${movement.id}/detail`);
  assert.equal(detail.status, 200, JSON.stringify(detail.body));
  assert.equal(detail.body.total, 3);
  assert.equal(detail.body.group.userName, 'admin');
  assert.ok(detail.body.items.some((i) => i.targetId === spec10IngredientId && i.targetName === 'Aguacate SPEC-0010' && i.unit === 'kg' && i.delta === 2.5 && i.stockBefore === 0));
  assert.ok(detail.body.items.some((i) => i.targetId === beer.id && i.targetName === 'Cerveza Nacional' && i.delta === -beforeBeer && i.stockBefore === beforeBeer));
  assert.ok(detail.body.items.every((i) => i.createdAt && i.userName));

  const invalid = await admin.api('/api/inventory/bulk-adjust', {
    method: 'POST',
    body: { items: [
      { targetType: 'INGREDIENT', targetId: spec10IngredientId, stock: '10' },
      { targetType: 'PRODUCT', targetId: beer.id, stock: 'insuficiente' },
    ] },
  });
  assert.equal(invalid.status, 400, JSON.stringify(invalid.body));
  assert.equal((await db.ingredient.findUniqueOrThrow({ where: { id: spec10IngredientId } })).stock, 2.5,
    'Rollback total: ninguna cantidad cambia si un dato es inválido');

  const negative = await admin.api('/api/inventory/bulk-adjust', {
    method: 'POST', body: { items: [{ targetType: 'INGREDIENT', targetId: spec10IngredientId, stock: '-3' }] },
  });
  assert.equal(negative.status, 400, JSON.stringify(negative.body));

  const composedBulk = await admin.api('/api/inventory/bulk-adjust', {
    method: 'POST', body: { items: [{ targetType: 'PRODUCT', targetId: burger.id, stock: '10' }] },
  });
  assert.equal(composedBulk.status, 400, JSON.stringify(composedBulk.body));

  await db.product.update({ where: { id: beer.id }, data: { stock: beforeBeer } });
  await db.inventoryMovement.deleteMany({ where: { groupId: bulk.body.groupId } });
  await db.saleProduct.deleteMany({ where: { productId: spec10ProductId } });
  await db.productIngredient.deleteMany({ where: { ingredientId: spec10IngredientId } });
  await db.product.delete({ where: { id: spec10ProductId } });
  await db.ingredient.delete({ where: { id: spec10IngredientId } });
  spec10ProductId = null;
  spec10IngredientId = null;
});

const superEmail = process.env.SUPERADMIN_EMAIL ?? 'superadmin@posant.demo';
const superPassword = process.env.SUPERADMIN_PASSWORD ?? 'super123';
const superAdmin = await login('', superEmail, superPassword, { expectTenant: false });
const testSlug = `spec-0001-test-${Date.now()}`;

await check('SUPERADMIN entra sin tenantSlug; ADMIN no puede entrar sin slug ni por slug como SUPERADMIN', async () => {
  assert.equal(superAdmin.session.user.role, 'SUPERADMIN');
  assert.equal(superAdmin.session.user.tenantId, null);
  const tenantAdminWithoutSlug = await login('', 'admin@posant.demo', 'admin123', { expectTenant: false, allowDenied: true });
  assert.notEqual(tenantAdminWithoutSlug.session.user?.role, 'SUPERADMIN');
  const superWithSlug = await login('hierba-mala', superEmail, superPassword, { expectTenant: false, allowDenied: true });
  assert.notEqual(superWithSlug.session.user?.role, 'SUPERADMIN', 'SUPERADMIN no debe autenticarse bajo un tenant');
});

await check('Plataforma: solo SUPERADMIN accede a /api/platform/tenants', async () => {
  assert.equal((await apiAnonymous('/api/platform/tenants')).status, 401);
  assert.equal((await admin.api('/api/platform/tenants')).status, 403);
  assert.equal((await admin.api('/api/platform/tenants', { method: 'POST', body: { slug: 'hack' } })).status, 403);
  const list = await superAdmin.api('/api/platform/tenants');
  assert.equal(list.status, 200, JSON.stringify(list.body));
  assert.ok(Array.isArray(list.body.items));
});

await check('SUPERADMIN crea tenant + branch + ADMIN en una transacción atómica', async () => {
  const payload = {
    slug: testSlug,
    name: 'Empresa SPEC-0001',
    type: 'FRUVER',
    branchName: 'Sede Única',
    adminEmail: `admin-${testSlug}@posant.demo`,
    adminUsername: 'admin-spec',
    adminPassword: 'clave-secreta-123',
  };
  const res = await superAdmin.api('/api/platform/tenants', { method: 'POST', body: payload });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const { tenant: created, branch, admin: createdAdmin } = res.body;
  assert.equal(created.slug, testSlug);
  assert.equal(created.createdById, superAdmin.session.user.id);
  assert.equal(branch.tenantId, created.id);
  assert.equal(createdAdmin.tenantId, created.id);
  assert.equal(createdAdmin.defaultBranchId, branch.id);
  assert.equal(createdAdmin.role, 'ADMIN');
  assert.equal(createdAdmin.password, undefined);
  const dbAdmin = await db.user.findUniqueOrThrow({ where: { id: createdAdmin.id } });
  assert.equal(await bcrypt.compare('clave-secreta-123', dbAdmin.password), true);

  const duplicate = await superAdmin.api('/api/platform/tenants', { method: 'POST', body: payload });
  assert.equal(duplicate.status, 409, JSON.stringify(duplicate.body));

  const newTenantAdmin = await login(testSlug, payload.adminEmail, payload.adminPassword);
  assert.equal(newTenantAdmin.session.user.tenantId, created.id);
  assert.equal((await newTenantAdmin.api('/api/platform/tenants')).status, 403);
  await checkTenantCruds(newTenantAdmin, created.id, branch.id, testSlug);
});

async function checkTenantCruds(newAdmin, tenantId, branchId, slug) {
  await check('ADMIN crea sucursal y usuario propios sin exponer password ni escalar roles', async () => {
    const otherTenant = await db.tenant.findUniqueOrThrow({ where: { slug: 'fruver-demo' } });
    const otherBranch = await db.branch.findFirstOrThrow({ where: { tenantId: otherTenant.id } });

    const branchRes = await newAdmin.api('/api/branches', { method: 'POST', body: { name: 'Sede Norte' } });
    assert.equal(branchRes.status, 201, JSON.stringify(branchRes.body));
    assert.equal(branchRes.body.item.tenantId, tenantId);

    const userRes = await newAdmin.api('/api/users', { method: 'POST', body: {
      username: 'mesero-nuevo', email: 'mesero@spec.demo', password: 'clave123',
      role: 'WORKER', defaultBranchId: branchRes.body.item.id,
    } });
    assert.equal(userRes.status, 201, JSON.stringify(userRes.body));
    assert.equal(userRes.body.item.tenantId, tenantId);
    assert.equal(userRes.body.item.password, undefined);
    const dbUser = await db.user.findUniqueOrThrow({ where: { id: userRes.body.item.id } });
    assert.equal(await bcrypt.compare('clave123', dbUser.password), true);

    const escalation = await newAdmin.api('/api/users', { method: 'POST', body: {
      username: 'super-hack', email: 'hack@spec.demo', password: 'clave123', role: 'SUPERADMIN',
    } });
    assert.ok([400, 403].includes(escalation.status), JSON.stringify(escalation.body));

    const crossBranch = await newAdmin.api('/api/users', { method: 'POST', body: {
      username: 'otro', email: 'otro@spec.demo', password: 'clave123', defaultBranchId: otherBranch.id,
    } });
    assert.equal(crossBranch.status, 400, JSON.stringify(crossBranch.body));

    const crossTenant = await newAdmin.api('/api/users', { method: 'POST', body: {
      username: 'foraneo', email: 'foraneo@spec.demo', password: 'clave123', tenantId: otherTenant.id,
    } });
    assert.equal(crossTenant.status, 400, JSON.stringify(crossTenant.body));

    const worker = await login(slug, 'mesero@spec.demo', 'clave123');
    assert.equal((await worker.api('/api/users')).status, 403);
    assert.equal((await worker.api('/api/branches')).status, 403);

    const admins = await newAdmin.api('/api/users');
    const own = admins.body.items.find((u) => u.role === 'ADMIN');
    const lastAdmin = await newAdmin.api(`/api/users/${own.id}`, { method: 'PATCH', body: { isActive: false } });
    assert.equal(lastAdmin.status, 409, JSON.stringify(lastAdmin.body));
  });

  await check('ADMIN crea categoría propia y producto solo con categoryId del tenant', async () => {
    const list = await newAdmin.api('/api/categories');
    assert.equal(list.status, 200, JSON.stringify(list.body));
    assert.ok(list.body.items.every((c) => c.tenantId === tenantId), 'Solo categorías propias');
    assert.ok(list.body.items.some((c) => c.name === 'Adiciones' && c.isAddition === true));

    const cat = await newAdmin.api('/api/categories', { method: 'POST', body: { name: 'Bebidas nuevas', isAddition: false } });
    assert.equal(cat.status, 201, JSON.stringify(cat.body));
    const product = await newAdmin.api('/api/products', { method: 'POST', body: {
      name: 'Gaseosa', price: 4000, stock: 5, hasDirectStock: true, categoryId: cat.body.item.id,
    } });
    assert.equal(product.status, 201, JSON.stringify(product.body));
    assert.equal(product.body.item.category, 'Bebidas nuevas');
  });
}

await check('SPEC-0009: Juegos de mesa listan/crean/editan/borran y WORKER no crea', async () => {
  await db.game.deleteMany({ where: { tenantId: tenant.id, name: { startsWith: 'SPEC-0009' } } });
  try {
    const list = await worker.api('/api/games');
    assert.equal(list.status, 200, JSON.stringify(list.body));
    assert.ok(Array.isArray(list.body.items));
    assert.equal((await worker.api('/api/games', { method: 'POST', body: { name: 'Juego prohibido' } })).status, 403);

    const created = await admin.api('/api/games', { method: 'POST', body: { name: 'SPEC-0009 Juego Z' } });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const id = created.body.item.id;
    const duplicate = await admin.api('/api/games', { method: 'POST', body: { name: 'SPEC-0009 Juego Z' } });
    assert.equal(duplicate.status, 409, JSON.stringify(duplicate.body));

    const renamed = await admin.api(`/api/games/${id}`, { method: 'PATCH', body: { name: 'SPEC-0009 Juego A' } });
    assert.equal(renamed.status, 200, JSON.stringify(renamed.body));
    assert.equal(renamed.body.item.name, 'SPEC-0009 Juego A');

    const sorted = await worker.api('/api/games?q=SPEC-0009');
    assert.equal(sorted.status, 200);
    assert.equal(sorted.body.items.length, 1);
    assert.equal((await admin.api(`/api/games/${id}`, { method: 'DELETE' })).status, 200);
  } finally {
    await db.game.deleteMany({ where: { tenantId: tenant.id, name: { startsWith: 'SPEC-0009' } } });
  }
});

await check('SPEC-0009: Cloudinary por tenant cifrado, secreto nunca expuesto y branch actualizado con scope', async () => {
  const original = await db.tenant.findUniqueOrThrow({ where: { id: tenant.id } });
  const branchBefore = await db.branch.findFirstOrThrow({ where: { tenantId: tenant.id } });
  const backup = {
    cloudinaryCloudName: original.cloudinaryCloudName,
    cloudinaryApiKey: original.cloudinaryApiKey,
    cloudinaryApiSecret: original.cloudinaryApiSecret,
    cloudinaryFolder: original.cloudinaryFolder,
  };
  try {
    const before = await admin.api('/api/settings');
    assert.equal(before.status, 200, JSON.stringify(before.body));
    assert.equal('cloudinaryApiSecret' in before.body.tenant, false, 'GET nunca devuelve el secreto');
    assert.equal(typeof before.body.tenant.cloudinaryConfigured, 'boolean');
    assert.equal((await worker.api('/api/settings', { method: 'PATCH', body: { name: 'Hack' } })).status, 403);

    const saved = await admin.api('/api/settings', {
      method: 'PATCH',
      body: {
        cloudinaryCloudName: 'spec0009-cloud',
        cloudinaryApiKey: '123456789012345',
        cloudinaryApiSecret: 'secreto-prueba-spec-0009',
        cloudinaryFolder: 'posant/tenant-test/providers',
      },
    });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal('cloudinaryApiSecret' in saved.body.tenant, false);
    assert.equal(saved.body.tenant.cloudinaryConfigured, true);
    const row = await db.tenant.findUniqueOrThrow({ where: { id: tenant.id } });
    assert.match(row.cloudinaryApiSecret ?? '', /^v1:/, 'El secreto se guarda cifrado');

    const preserved = await admin.api('/api/settings', {
      method: 'PATCH',
      body: { cloudinaryApiSecret: '', cloudinaryFolder: 'posant/tenant-test/otra' },
    });
    assert.equal(preserved.status, 200);
    const afterPreserve = await db.tenant.findUniqueOrThrow({ where: { id: tenant.id } });
    assert.equal(afterPreserve.cloudinaryApiSecret, row.cloudinaryApiSecret, 'Secreto vacío conserva el actual');
    assert.equal(afterPreserve.cloudinaryFolder, 'posant/tenant-test/otra');

    const branch = await db.branch.findFirstOrThrow({ where: { tenantId: tenant.id } });
    const branchSaved = await admin.api('/api/settings', {
      method: 'PATCH',
      body: { branchId: branch.id, branchPhone: '555-1234' },
    });
    assert.equal(branchSaved.status, 200, JSON.stringify(branchSaved.body));

    const cleared = await admin.api('/api/settings', { method: 'PATCH', body: { clearCloudinary: true } });
    assert.equal(cleared.status, 200);
    assert.equal(cleared.body.tenant.cloudinaryConfigured, false);
    const afterClear = await db.tenant.findUniqueOrThrow({ where: { id: tenant.id } });
    assert.equal(afterClear.cloudinaryApiSecret, null);
  } finally {
    await db.tenant.update({ where: { id: tenant.id }, data: backup });
    await db.branch.update({ where: { id: branchBefore.id }, data: { phone: branchBefore.phone } });
  }
});

await check('SPEC-0009: movimientos de proveedor sin comprobante y rechazo de imagen sin Cloudinary', async () => {
  const original = await db.tenant.findUniqueOrThrow({ where: { id: tenant.id } });
  const backup = {
    cloudinaryCloudName: original.cloudinaryCloudName,
    cloudinaryApiKey: original.cloudinaryApiKey,
    cloudinaryApiSecret: original.cloudinaryApiSecret,
    cloudinaryFolder: original.cloudinaryFolder,
  };
  await db.tenant.update({ where: { id: tenant.id }, data: {
    cloudinaryCloudName: null, cloudinaryApiKey: null, cloudinaryApiSecret: null, cloudinaryFolder: null,
  } });

  const providers = await admin.api('/api/providers');
  assert.equal(providers.status, 200);
  const providerId = providers.body.items[0].id;
  const created = await admin.api('/api/providers/movements', {
    method: 'POST', body: { providerId, type: 'PAYMENT', amount: 1234, description: 'SPEC-0009' },
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const id = created.body.item.id;
  assert.equal(created.body.item.imageUrl, null);

  const noConfig = await admin.api('/api/providers/movements', {
    method: 'POST',
    body: { providerId, type: 'INVOICE', amount: 1000, image: 'data:image/png;base64,iVBORw0KGgo=' },
  });
  assert.equal(noConfig.status, 400, JSON.stringify(noConfig.body));
  assert.match(noConfig.body?.error?.message ?? '', /Cloudinary/i);

  const detail = await admin.api(`/api/providers/${providerId}/detail`);
  assert.equal(detail.status, 200);
  assert.equal(detail.body.item.cloudinaryConfigured, false);
  assert.ok(detail.body.item.movements.every((m) => !('imageUrl' in m) && typeof m.hasImage === 'boolean'));
  const withoutImage = await admin.api(`/api/providers/movements/${id}/image`);
  assert.equal(withoutImage.status, 404);

  const deleted = await admin.api(`/api/providers/movements/${id}`, { method: 'DELETE' });
  assert.equal(deleted.status, 200);
  assert.equal(deleted.body.ok, true);
  await db.tenant.update({ where: { id: tenant.id }, data: backup });
});

await check('Limpieza de tenant de prueba', async () => {
  const created = await db.tenant.findUnique({ where: { slug: testSlug } });
  if (created) {
    await db.user.deleteMany({ where: { tenantId: created.id } });
    await db.product.deleteMany({ where: { tenantId: created.id } });
    await db.category.deleteMany({ where: { tenantId: created.id } });
    await db.branch.deleteMany({ where: { tenantId: created.id } });
    await db.tenant.delete({ where: { id: created.id } });
  }
});

await check('SPEC-0018: desactivar usuario invalida su sesión cookie activa y protege al último ADMIN', async () => {
  const suffix = Date.now();
  const username = `inactive_${suffix}`;
  const email = `${username}@posant.demo`;
  const created = await admin.api('/api/users', {
    method: 'POST',
    body: { username, email, password: 'temp123', role: 'WORKER', defaultBranchId: admin.session.user.defaultBranchId ?? null },
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const targetId = created.body.item.id;
  const session = await login('hierba-mala', username, 'temp123');
  assert.equal((await session.api('/api/inventory')).status, 200);

  const blocked = await admin.api(`/api/users/${targetId}`, { method: 'DELETE' });
  assert.equal(blocked.status, 200, JSON.stringify(blocked.body));
  assert.equal((await session.api('/api/inventory')).status, 401, 'La cookie vigente debe quedar invalidada');
  const loginAgain = await login('hierba-mala', username, 'temp123', { allowDenied: true });
  assert.equal(loginAgain.session?.user?.id, undefined);

  const self = await admin.api(`/api/users/${admin.session.user.id}`, { method: 'DELETE' });
  assert.equal(self.status, 400, JSON.stringify(self.body));
  const admins = await db.user.count({ where: { tenantId: tenant.id, role: 'ADMIN', isActive: true } });
  if (admins === 1) {
    const last = await admin.api(`/api/users/${admin.session.user.id}`, { method: 'PATCH', body: { role: 'WORKER' } });
    assert.equal(last.status, 409, JSON.stringify(last.body));
  }
  const reactivated = await admin.api(`/api/users/${targetId}`, { method: 'PATCH', body: { isActive: true } });
  assert.equal(reactivated.status, 200);
  await admin.api(`/api/users/${targetId}`, { method: 'DELETE' });
  await db.user.deleteMany({ where: { id: targetId, isActive: false } });
});

await check('SPEC-0021: orden de inventario guardado por usuario y aislado entre usuarios', async () => {
  const inv = await admin.api('/api/inventory');
  assert.equal(inv.status, 200);
  assert.ok(inv.body.categories.length >= 1);
  const group = inv.body.categories[0];
  const orders = [
    { targetType: 'CATEGORY', targetId: Number(group.id ?? 0), position: 0 },
    ...group.items.slice(0, 2).map((item, idx) => ({ targetType: item.targetType, targetId: item.id, position: idx })),
  ];
  const saved = await admin.api('/api/inventory/order', { method: 'POST', body: { orders } });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  const got = await admin.api('/api/inventory/order');
  assert.equal(got.status, 200);
  assert.equal(got.body.orders.length, orders.length);
  const after = await admin.api('/api/inventory');
  assert.equal(after.body.hasCustomOrder, true);
  const workerOrder = await worker.api('/api/inventory/order');
  assert.equal(workerOrder.body.orders.length, 0, 'El orden de ADMIN no debe afectar a WORKER');
  const reset = await admin.api('/api/inventory/order', { method: 'DELETE' });
  assert.equal(reset.status, 200);
  assert.equal((await admin.api('/api/inventory')).body.hasCustomOrder, false);
});

await check('SPEC-0022: venta «Para mí» genera deuda, descuenta stock, no afecta caja y solo ADMIN marca pagado', async () => {
  const originalDiscount = (await db.tenant.findUniqueOrThrow({ where: { id: tenant.id } })).staffDiscountPercent;
  await db.tenant.update({ where: { id: tenant.id }, data: { staffDiscountPercent: 25 } });
  const product = await db.product.findFirst({ where: { tenantId: tenant.id, isActive: true, stock: { gt: 1 }, hasDirectStock: true, ingredients: { none: {} } } })
    ?? await db.product.findFirstOrThrow({ where: { tenantId: tenant.id, isActive: true, stock: { gt: 1 } } });
  const directStock = product.hasDirectStock;
  const stockBefore = product.stock;
  const movementsBefore = await db.inventoryMovement.count({ where: { tenantId: tenant.id } });
  const price = product.price;
  const exemptBefore = product.isStaffDiscountExempt;
  await db.product.update({ where: { id: product.id }, data: { isStaffDiscountExempt: false } });

  const totalsBefore = await admin.api('/api/sales/today');
  const created = await worker.api('/api/sales', {
    method: 'POST',
    body: {
      items: [{ productId: product.id, quantity: 1, additions: [] }],
      orderType: 'TAKEAWAY',
      table: 'NEGRO',
      isStaffSale: true,
    },
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const sale = created.body.sale;
  assert.equal(sale.isStaffSale, true);
  assert.equal(sale.status, 'OPEN');
  assert.equal(sale.cashSessionId, null);
  assert.equal(sale.payments.length, 0);
  assert.equal(sale.staffDiscountPercent, 25);
  assert.equal(sale.staffDiscountAmount, Math.round(price * 25) / 100);
  assert.equal(sale.staffDebtAmount, Math.round((price - sale.staffDiscountAmount) * 100) / 100);
  const stockAfter = (await db.product.findUniqueOrThrow({ where: { id: product.id } })).stock;
  const movementsAfter = await db.inventoryMovement.count({ where: { tenantId: tenant.id } });
  if (directStock) assert.ok(stockAfter < stockBefore, 'La venta de personal debe descontar inventario');
  assert.ok(movementsAfter > movementsBefore, 'La venta de personal debe registrar movimientos de inventario');
  const totalsAfter = await admin.api('/api/sales/today');
  assert.equal(totalsAfter.body.total, totalsBefore.body.total, 'No debe alterar totales del día');
  const payAttempt = await admin.api(`/api/sales/${sale.id}/pay`, { method: 'POST', body: { paymentType: 'CASH' } });
  assert.equal(payAttempt.status, 409);

  const workerDebts = await worker.api('/api/staff-debts');
  assert.equal(workerDebts.status, 200);
  assert.ok(workerDebts.body.items.every((i) => i.staffUserId === worker.session.user.id));
  const workerPay = await worker.api(`/api/staff-debts/${sale.id}/pay`, { method: 'POST' });
  assert.equal(workerPay.status, 403);
  const adminPay = await admin.api(`/api/staff-debts/${sale.id}/pay`, { method: 'POST' });
  assert.equal(adminPay.status, 200, JSON.stringify(adminPay.body));
  assert.ok(adminPay.body.item.staffDebtPaidAt);
  assert.equal(adminPay.body.item.status, 'OPEN');

  const voided = await admin.api(`/api/sales/${sale.id}`, { method: 'DELETE', body: { reason: 'Prueba SPEC-0022' } });
  assert.equal(voided.status, 200, JSON.stringify(voided.body));
  assert.equal(voided.body.item.stockReversed, true);
  await db.product.update({ where: { id: product.id }, data: { isStaffDiscountExempt: exemptBefore } });
  await db.tenant.update({ where: { id: tenant.id }, data: { staffDiscountPercent: originalDiscount } });
});

await check('Borrador de precios: agregar ítem a un lote DRAFT sin error interno', async () => {
  const product = await db.product.findFirst({ where: { tenantId: tenant.id } });
  assert.ok(product, 'Debe existir al menos un producto del tenant');
  const batch = await admin.api('/api/price-drafts', {
    method: 'POST', body: { name: 'Regresión agregar ítem', items: [] },
  });
  assert.equal(batch.status, 201, JSON.stringify(batch.body));
  const batchId = batch.body.item.id;
  const added = await admin.api(`/api/price-drafts/${batchId}/items`, {
    method: 'POST', body: { items: [{ productId: product.id, draftPrice: product.price + 100 }] },
  });
  assert.equal(added.status, 201, JSON.stringify(added.body));
  assert.equal(added.body.item.items.length, 1);
  assert.equal(added.body.item.items[0].draftPrice, product.price + 100);
  const cancelled = await admin.api(`/api/price-drafts/${batchId}/cancel`, { method: 'POST' });
  assert.equal(cancelled.status, 200, JSON.stringify(cancelled.body));
});

await check('SPEC-0023: solo hasDirectStock descuenta stock; sin receta ni flag es control interno', async () => {
  const menuCat = await db.category.findFirstOrThrow({ where: { tenantId: tenant.id, isInventory: false } });
  const noStock = await admin.api('/api/products', {
    method: 'POST', body: { name: 'Maicito SPEC-0023', price: 3000, categoryId: menuCat.id },
  });
  assert.equal(noStock.status, 201, JSON.stringify(noStock.body));
  assert.equal(noStock.body.item.hasDirectStock, false);
  assert.equal(noStock.body.item.stock, 0);
  const direct = await admin.api('/api/products', {
    method: 'POST', body: { name: 'Gaseosa SPEC-0023', price: 4000, stock: 3, hasDirectStock: true, categoryId: menuCat.id },
  });
  assert.equal(direct.status, 201, JSON.stringify(direct.body));
  let saleId = null;
  try {
    const overview = await admin.api('/api/inventory');
    assert.ok(overview.body.items.some((i) => i.targetType === 'PRODUCT' && i.id === direct.body.item.id));
    assert.ok(!overview.body.items.some((i) => i.targetType === 'PRODUCT' && i.id === noStock.body.item.id));
    const blockedAdjust = await admin.api('/api/inventory/adjust', {
      method: 'POST', body: { targetType: 'PRODUCT', targetId: noStock.body.item.id, delta: 1 },
    });
    assert.equal(blockedAdjust.status, 400, JSON.stringify(blockedAdjust.body));
    if (!(await admin.api('/api/cash-sessions')).body.item) {
      const opened = await worker.api('/api/cash-sessions', { method: 'POST', body: { openingCash: 100000 } });
      assert.equal(opened.status, 201, JSON.stringify(opened.body));
    }
    const movementsBefore = await db.inventoryMovement.count({ where: { tenantId: tenant.id } });
    const sale = await admin.api('/api/sales', {
      method: 'POST',
      body: {
        items: [
          { productId: noStock.body.item.id, quantity: 2 },
          { productId: direct.body.item.id, quantity: 1 },
        ],
        table: '4', payNow: true, paymentType: 'CASH',
      },
    });
    assert.equal(sale.status, 201, JSON.stringify(sale.body));
    saleId = sale.body.sale.id;
    const movementsAfter = await db.inventoryMovement.count({ where: { tenantId: tenant.id } });
    assert.equal(movementsAfter - movementsBefore, 1, 'Solo el producto con stock directo genera movimiento');
    const directRow = await db.product.findUniqueOrThrow({ where: { id: direct.body.item.id } });
    assert.equal(directRow.stock, 2);
  } finally {
    if (saleId) {
      await db.salePayment.deleteMany({ where: { saleId } });
      await db.saleProductAddition.deleteMany({ where: { saleProduct: { saleId } } });
      await db.saleProduct.deleteMany({ where: { saleId } });
      await db.sale.delete({ where: { id: saleId } }).catch(() => {});
    }
    await db.inventoryMovement.deleteMany({ where: { productId: direct.body.item.id } });
    await db.product.deleteMany({ where: { id: { in: [noStock.body.item.id, direct.body.item.id] } } });
  }
});

await check('SPEC-0024: ADMIN exime un producto del descuento de personal desde /api/products y WORKER no puede', async () => {
  const menuCat = await db.category.findFirstOrThrow({ where: { tenantId: tenant.id, isInventory: false } });
  const created = await admin.api('/api/products', {
    method: 'POST', body: { name: 'Exento personal', price: 10000, categoryId: menuCat.id },
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const productId = created.body.item.id;
  const originalDiscount = (await db.tenant.findUniqueOrThrow({ where: { id: tenant.id } })).staffDiscountPercent;
  let saleId = null;
  try {
    const denied = await worker.api(`/api/products/${productId}`, {
      method: 'PATCH', body: { isStaffDiscountExempt: true },
    });
    assert.equal(denied.status, 403, JSON.stringify(denied.body));
    const patched = await admin.api(`/api/products/${productId}`, {
      method: 'PATCH', body: { isStaffDiscountExempt: true },
    });
    assert.equal(patched.status, 200, JSON.stringify(patched.body));
    assert.equal(patched.body.item.isStaffDiscountExempt, true);
    await db.tenant.update({ where: { id: tenant.id }, data: { staffDiscountPercent: 25 } });
    const sale = await worker.api('/api/sales', {
      method: 'POST',
      body: { items: [{ productId, quantity: 1 }], orderType: 'TAKEAWAY', table: 'NEGRO', isStaffSale: true },
    });
    assert.equal(sale.status, 201, JSON.stringify(sale.body));
    saleId = sale.body.sale.id;
    assert.equal(sale.body.sale.staffDiscountPercent, 25);
    assert.equal(sale.body.sale.staffDiscountAmount, 0);
    assert.equal(sale.body.sale.staffDebtAmount, 10000);
  } finally {
    if (saleId) await db.sale.delete({ where: { id: saleId } }).catch(() => {});
    await db.product.delete({ where: { id: productId } }).catch(() => {});
    await db.tenant.update({ where: { id: tenant.id }, data: { staffDiscountPercent: originalDiscount } });
  }
});

await check('SPEC-0025/0026: categoría de inventario solo con stock directo y precio Rappi calculado', async () => {
  const menuCat = await db.category.findFirstOrThrow({ where: { tenantId: tenant.id, isInventory: false } });
  const invCat = await db.category.findFirstOrThrow({ where: { tenantId: tenant.id, isInventory: true } });
  const created = await admin.api('/api/products', {
    method: 'POST',
    body: {
      name: 'Control interno test', price: 10000, categoryId: menuCat.id,
      inventoryCategoryId: invCat.id, stock: 7, rappiPrice: 1, hasDirectStock: false,
    },
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const productId = created.body.item.id;
  let row = await db.product.findUniqueOrThrow({ where: { id: productId } });
  assert.equal(row.inventoryCategoryId, null);
  assert.equal(row.stock, 0);
  assert.equal(row.rappiPrice, 13500);

  const patched = await admin.api(`/api/products/${productId}`, {
    method: 'PATCH', body: { price: 20000, rappiPrice: 1, inventoryCategoryId: invCat.id },
  });
  assert.equal(patched.status, 200, JSON.stringify(patched.body));
  row = await db.product.findUniqueOrThrow({ where: { id: productId } });
  assert.equal(row.rappiPrice, 27000);
  assert.equal(row.inventoryCategoryId, null);

  const direct = await admin.api(`/api/products/${productId}`, {
    method: 'PATCH', body: { hasDirectStock: true, inventoryCategoryId: invCat.id, stock: 5, minStock: 1, rappiPrice: 2 },
  });
  assert.equal(direct.status, 200, JSON.stringify(direct.body));
  row = await db.product.findUniqueOrThrow({ where: { id: productId } });
  assert.equal(row.hasDirectStock, true);
  assert.equal(row.inventoryCategoryId, invCat.id);
  assert.equal(row.stock, 5);
  assert.equal(row.rappiPrice, 27000);

  const catalog = await worker.api('/api/catalog/search?q=Control%20interno%20test');
  assert.equal(catalog.status, 200);
  assert.equal(catalog.body.items.find((i) => i.id === productId).rappiPrice, 27000);
  await db.product.delete({ where: { id: productId } });
});

await check('SPEC-0026/0027: porcentaje Rappi configurable y borrador masivo con lista descendente y publicación', async () => {
  const originalPercent = Number((await db.tenant.findUniqueOrThrow({ where: { id: tenant.id } })).rappiMarginPercent ?? 35);
  const menuCat = await db.category.findFirstOrThrow({ where: { tenantId: tenant.id, isInventory: false } });
  const p1 = await admin.api('/api/products', { method: 'POST', body: { name: 'Draft Test A', price: 10000, categoryId: menuCat.id } });
  const p2 = await admin.api('/api/products', { method: 'POST', body: { name: 'Draft Test B', price: 8000, categoryId: menuCat.id } });
  assert.equal(p1.status, 201, JSON.stringify(p1.body));
  assert.equal(p2.status, 201, JSON.stringify(p2.body));
  const ids = [p1.body.item.id, p2.body.item.id];
  let batchId = null;
  try {
    const denied = await worker.api('/api/settings', { method: 'PATCH', body: { rappiMarginPercent: 20 } });
    assert.equal(denied.status, 403);
    const settings = await admin.api('/api/settings', { method: 'PATCH', body: { rappiMarginPercent: 20 } });
    assert.equal(settings.status, 200, JSON.stringify(settings.body));
    assert.equal(Number(settings.body.tenant.rappiMarginPercent), 20);
    assert.equal((await db.product.findUniqueOrThrow({ where: { id: ids[0] } })).rappiPrice, 12000);
    const catalog = await worker.api('/api/catalog/search?q=Draft%20Test%20A');
    assert.equal(catalog.status, 200);
    assert.equal(catalog.body.items.find((i) => i.id === ids[0]).rappiPrice, 12000);

    const created = await admin.api('/api/price-drafts', { method: 'POST', body: { name: 'Lote Test SPEC-0027', items: [] } });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    batchId = created.body.item.id;
    const added = await admin.api(`/api/price-drafts/${batchId}/items`, {
      method: 'POST',
      body: {
        items: [
          { productId: ids[0], draftPrice: 15000, draftRappiPrice: 1, notes: 'subida' },
          { productId: ids[1], draftPrice: 9000, draftRappiPrice: 2 },
        ],
      },
    });
    assert.equal(added.status, 201, JSON.stringify(added.body));
    assert.equal(added.body.item.items.length, 2);
    const draftA = added.body.item.items.find((i) => i.productId === ids[0]);
    assert.equal(draftA.draftRappiPrice, 18000);
    assert.equal(draftA.currentPrice, 10000);

    const list = await admin.api('/api/price-drafts');
    assert.equal(list.status, 200);
    const sorted = [...list.body.items].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt) || b.id - a.id);
    assert.deepEqual(list.body.items.map((i) => i.id), sorted.map((i) => i.id), 'Lotes en orden descendente');

    const published = await admin.api(`/api/price-drafts/${batchId}/publish`, { method: 'POST' });
    assert.equal(published.status, 200, JSON.stringify(published.body));
    assert.equal(published.body.item.status, 'PUBLISHED');
    const afterA = await db.product.findUniqueOrThrow({ where: { id: ids[0] } });
    assert.equal(afterA.price, 15000);
    assert.equal(afterA.rappiPrice, 18000);
    const history = await db.priceHistory.findMany({ where: { tenantId: tenant.id, batchId } });
    assert.equal(history.length, 2);
    assert.ok(history.some((h) => h.productId === ids[0] && h.oldPrice === 10000 && h.newPrice === 15000 && h.newRappi === 18000));
  } finally {
    if (batchId) await db.priceDraftBatch.deleteMany({ where: { id: batchId } });
    await db.priceHistory.deleteMany({ where: { tenantId: tenant.id, productId: { in: ids } } });
    await db.product.deleteMany({ where: { id: { in: ids } } });
    await db.tenant.update({ where: { id: tenant.id }, data: { rappiMarginPercent: originalPercent } });
    const products = await db.product.findMany({ where: { tenantId: tenant.id }, select: { id: true, price: true } });
    for (const p of products) {
      const rappiPrice = Math.round((p.price * (1 + originalPercent / 100) + Number.EPSILON) * 100) / 100;
      await db.product.update({ where: { id: p.id }, data: { rappiPrice } });
    }
  }
});

await db.$disconnect();
const failed = results.filter(([, status]) => status !== 'OK');
console.log(`\n${results.length - failed.length}/${results.length} verificaciones exitosas`);
if (failed.length) process.exitCode = 1;
