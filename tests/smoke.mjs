// Live smoke checks for remaining API workflows (requires running server + seeded DB).
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('dotenv').config();
const { PrismaClient } = require('@prisma/client');

const BASE = process.env.POSANT_BASE_URL ?? 'http://127.0.0.1:3000';
const db = new PrismaClient();
const results = [];

async function check(name, fn) {
  try {
    await fn();
    results.push(true);
    console.log(`✔ ${name}`);
  } catch (error) {
    results.push(false);
    console.error(`✖ ${name}\n  ${error.message}`);
  }
}

async function login(tenantSlug, identifier, password) {
  const jar = new Map();
  const store = (res) => {
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const [pair] = c.split(';');
      const i = pair.indexOf('=');
      if (i > 0) jar.set(pair.slice(0, i), pair.slice(i + 1));
    }
  };
  const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
  const csrf = await fetch(`${BASE}/api/auth/csrf`);
  store(csrf);
  const { csrfToken } = await csrf.json();
  const res = await fetch(`${BASE}/api/auth/callback/credentials`, {
    method: 'POST', redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: cookie() },
    body: new URLSearchParams({ csrfToken, tenantSlug, identifier, password, json: 'true', callbackUrl: `${BASE}/pos` }),
  });
  store(res);
  return async (path, { method = 'GET', body } = {}) => {
    const r = await fetch(`${BASE}${path}`, {
      method,
      headers: { ...(body ? { 'content-type': 'application/json' } : {}), cookie: cookie() },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch {}
    return { status: r.status, json, text };
  };
}

const admin = await login('hierba-mala', 'admin@posant.demo', 'admin123');
const worker = await login('hierba-mala', 'worker@posant.demo', 'worker123');
const tenant = await db.tenant.findUniqueOrThrow({ where: { slug: 'hierba-mala' } });
const beer = await db.product.findFirstOrThrow({ where: { tenantId: tenant.id, name: 'Cerveza Nacional' } });
const pan = await db.ingredient.findFirstOrThrow({ where: { tenantId: tenant.id, name: 'Pan brioche' } });

await check('Búsqueda de catálogo por código de barras y flag isAddition', async () => {
  const r = await admin('/api/catalog/search?q=7701000000011');
  assert.equal(r.status, 200, r.text);
  const burger = (r.json.items ?? []).find((p) => p.name === 'Hamburguesa Clásica');
  assert.ok(burger);
  assert.equal(burger.category, 'Hamburguesas');
  assert.equal(burger.isAddition, false);
  const all = await admin('/api/catalog/search');
  assert.equal(all.status, 200, all.text);
  const existingAddition = (all.json.items ?? []).find((p) => p.isAddition === true);
  if (existingAddition) {
    assert.equal(existingAddition.category, 'Adiciones');
  } else {
    const cats = await admin('/api/categories');
    const additionCat = (cats.json.items ?? []).find((c) => c.isAddition === true);
    assert.ok(additionCat, 'Debe existir una categoría de adiciones');
    const created = await admin('/api/products', { method: 'POST', body: {
      name: 'Queso extra (smoke)', price: 2000, stock: 10, categoryId: additionCat.id,
    } });
    assert.equal(created.status, 201, created.text);
    const additions = await admin('/api/catalog/search?q=Queso%20extra');
    assert.ok((additions.json.items ?? []).some((p) => p.name === 'Queso extra (smoke)' && p.isAddition === true));
    await db.saleProduct.deleteMany({ where: { productId: created.json.item.id } });
    await db.product.delete({ where: { id: created.json.item.id } });
  }
});

await check('WORKER ajusta inventario con auditoría', async () => {
  const r = await worker('/api/inventory/adjust', { method: 'POST', body: {
    targetType: 'INGREDIENT', targetId: pan.id, delta: 2, type: 'PURCHASE_IN', reason: 'Smoke',
  } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.item.delta, 2);
  const undo = await worker('/api/inventory/adjust', { method: 'POST', body: {
    targetType: 'INGREDIENT', targetId: pan.id, delta: -2, type: 'ADJUSTMENT', reason: 'Smoke undo',
  } });
  assert.equal(undo.status, 200, undo.text);
  const movements = await admin('/api/inventory/movements?targetType=INGREDIENT');
  assert.equal(movements.status, 200);
  assert.ok(movements.json.items.some((m) => m.reference === 'ADJUST:Smoke'));
});

await check('Publicación atómica de borrador de precios + PriceHistory', async () => {
  const original = beer.price;
  const created = await admin('/api/price-drafts', { method: 'POST', body: {
    name: 'Smoke pricing', items: [{ productId: beer.id, draftPrice: 7000 }],
  } });
  assert.equal(created.status, 201, created.text);
  const batchId = created.json.item.id;
  const published = await admin(`/api/price-drafts/${batchId}/publish`, { method: 'POST' });
  assert.equal(published.status, 200, published.text);
  assert.equal((await db.product.findUniqueOrThrow({ where: { id: beer.id } })).price, 7000);
  const history = await db.priceHistory.findFirstOrThrow({ where: { tenantId: tenant.id, productId: beer.id, batchId } });
  assert.equal(history.oldPrice, original);
  assert.equal(history.newPrice, 7000);
  await db.product.update({ where: { id: beer.id }, data: { price: original } });
});

await check('SPEC-0006: cron 05:00 protegido, cierra con diferencia 0 y sin cierre manual', async () => {
  assert.equal((await fetch(`${BASE}/api/cron/close-cash-sessions`, { method: 'POST' })).status, 401);
  const wrong = await fetch(`${BASE}/api/cron/close-cash-sessions`, {
    method: 'POST', headers: { authorization: 'Bearer incorrecto' },
  });
  assert.equal(wrong.status, 401);

  const adminUser = await db.user.findFirstOrThrow({ where: { tenantId: tenant.id, role: 'ADMIN' } });
  const branch = await db.branch.findFirstOrThrow({ where: { tenantId: tenant.id } });
  const openedAt = new Date();
  openedAt.setDate(openedAt.getDate() - 2);
  openedAt.setHours(5, 10, 0, 0);
  const due = await db.cashRegisterSession.create({
    data: { tenantId: tenant.id, branchId: branch.id, openedById: adminUser.id, openingCash: 50000, expectedCash: 50000, openedAt },
  });
  try {
    const cron = await fetch(`${BASE}/api/cron/close-cash-sessions`, {
      method: 'POST', headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
    });
    const cronText = await cron.text();
    assert.equal(cron.status, 200, cronText);
    const body = JSON.parse(cronText);
    assert.ok(body.sessions.some((s) => s.id === due.id));
    const closed = await db.cashRegisterSession.findUniqueOrThrow({ where: { id: due.id } });
    assert.equal(closed.declaredCash, 50000);
    assert.equal(closed.differenceCash, 0);
    assert.equal(closed.closedById, null);
    const expectedClose = new Date(openedAt.getFullYear(), openedAt.getMonth(), openedAt.getDate() + 1, 5, 0, 0);
    assert.equal(closed.closedAt.getTime(), expectedClose.getTime());
  } finally {
    await db.cashRegisterSession.delete({ where: { id: due.id } }).catch(() => {});
  }

  const current = await admin('/api/cash-sessions');
  let session = current.json.item;
  if (!session) {
    const opened = await worker('/api/cash-sessions', { method: 'POST', body: { openingCash: 100000 } });
    assert.equal(opened.status, 201, opened.text);
    session = opened.json.item;
  }
  const manualClose = await admin(`/api/cash-sessions/${session.id}/close`, { method: 'POST', body: { declaredCash: 100000 } });
  assert.equal(manualClose.status, 404, manualClose.text);
});

await check('Reportes y proveedores: ADMIN OK, WORKER 403', async () => {
  const report = await admin('/api/reports?rangeDays=7&maWindow=3');
  assert.equal(report.status, 200, report.text);
  assert.equal(typeof report.json.totals.openingCash, 'number');
  assert.ok(Array.isArray(report.json.byCategory));
  assert.equal(report.json.dailyReport.length, 7);
  assert.ok(report.json.byCategory.some((c) => c.products.some((p) => p.quantity === 0)));
  assert.equal((await worker('/api/reports')).status, 403);
  assert.equal((await admin('/api/providers')).status, 200);
  assert.equal((await worker('/api/providers')).status, 403);
});

await check('Ajustes de configuración y ticket', async () => {
  const settings = await admin('/api/settings');
  assert.equal(settings.status, 200, settings.text);
  const patched = await admin('/api/settings', { method: 'PATCH', body: { themeMode: 'DARK' } });
  assert.equal(patched.status, 200, patched.text);
  await admin('/api/settings', { method: 'PATCH', body: { themeMode: 'LIGHT' } });
  const voided = await db.sale.findFirst({ where: { tenantId: tenant.id, status: 'VOIDED' }, orderBy: { id: 'desc' } });
  if (voided) {
    const ticket = await admin(`/api/sales/${voided.id}/ticket`);
    assert.equal(ticket.status, 200, ticket.text);
    assert.match(ticket.text, /Venta #/);
  }
});

await db.$disconnect();
const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} verificaciones exitosas`);
if (failed) process.exitCode = 1;
