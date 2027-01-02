import test from 'node:test';
import assert from 'node:assert/strict';

import { can, PERMISSIONS } from '@/config/permissions';
import { userSchema, branchSchema, categorySchema, productSchema, ingredientSchema, platformTenantSchema } from '@/config/schemas';
import { UNIT_OPTIONS } from '@/config/units';
import { groupItemsByCategory } from '@/core/catalog/group-by-category';
import { parseStockQuantity } from '@/core/inventory/stock-input';
import { movementGroupWhere, groupMovementRows } from '@/application/inventory/inventory-service';
import CapabilityRegistry from '@/modules/registry/capability-registry';
import { getInventoryStrategy } from '@/modules/strategies/inventory';
import { applyStockChanges } from '@/core/inventory/stock-policy';
import { calculateChange, calculateRappiPrice, calculateSaleTotals, calculateStaffSaleTotals, splitPayments } from '@/core/sales/pricing';
import { ORDER_TYPES } from '@/core/sales/order-types';
import { formatComanda, formatTicket, buildWhatsAppLink } from '@/infrastructure/printers/thermal';
import { normalizeTableReference, formatTableLine, tableInputValue } from '@/core/sales/table-reference';
import { groupSaleProducts, groupSaleProductsByCategory } from '@/core/sales/sale-summary';
import { formatThousands, parseThousands, autofillTransfer } from '@/core/sales/money-input';
import { enforceTenantScope, runWithTenant } from '@/infrastructure/db/prisma/tenant-guard';
import { accentInkFor } from '@/lib/theme';
import { formatRelativeAge } from '@/lib/relative-age';
import { extractAccountDigits } from '@/core/providers/account-number';
import { encryptSecret, decryptSecret, isEncryptedSecret } from '@/core/security/secret-box';
import {
  signCloudinaryParams, publicIdFromCloudinaryUrl, isCloudinaryImageUrl, parseReceiptImage,
  testCloudinaryConfig,
} from '@/infrastructure/storage/cloudinary-uploader';
import { NAV_ITEMS, MORE_ITEMS } from '@/config/permissions';
import { getEntity } from '@/config/entities';
import {
  businessDayStart, businessDayEnd, businessDayKey, businessDayRangeFromKey,
  businessDayStartFromKey, calendarDayRangeFromKey, addDaysToKey, movingAverage, variationPercent,
  parseAlertTime, formatDateTimeLocalInAppZone,
} from '@/lib/business-day';
import { advanceWeeklyUntilFuture } from '@/application/notifications/alert-schedule';
import { urlBase64ToUint8Array } from '@/lib/vapid-key';
import {
  htmlToPlainText, parseTransferAmount, parseTransferTimestamp, detectTransferSource,
  parseTransferEmail, extractRecentTransfers,
} from '@/core/transfers/transfer-parser';

const ctx = {
  tenantId: 1,
  branchId: 1,
  userId: 7,
  role: 'ADMIN',
  stockZeroPolicy: 'BLOCK',
};

// 1. RBAC: WORKER bloqueado en catálogo/reportes/config/anulación/descuentos
test('RBAC: WORKER solo inventario + ventas/impresión/compartir', () => {
  assert.equal(can('WORKER', 'products:create'), false);
  assert.equal(can('WORKER', 'ingredients:create'), false);
  assert.equal(can('WORKER', 'providers:read'), false);
  assert.equal(can('WORKER', 'reports:read'), false);
  assert.equal(can('WORKER', 'settings:update'), false);
  assert.equal(can('WORKER', 'sales:void'), false);
  assert.equal(can('WORKER', 'sales:delete'), false);
  assert.equal(can('WORKER', 'sales:totals'), false);
  assert.equal(can('WORKER', 'sales:discount'), false);
  assert.equal('cash:close' in PERMISSIONS, false, 'No existe cierre manual de caja');
  assert.equal('cash:read' in PERMISSIONS, false, 'No existe historial/pantalla de caja');
  assert.equal(can('WORKER', 'cash:open'), true);

  for (const permission of ['inventory:read', 'inventory:adjust', 'sales:create', 'sales:update', 'sales:pay', 'sales:print', 'sales:share', 'cash:open']) {
    assert.equal(can('WORKER', permission), true, permission);
  }
  for (const permission of Object.keys(PERMISSIONS)) {
    assert.equal(can('ADMIN', permission), permission !== 'platform:manage', permission);
    assert.equal(can('SUPERADMIN', permission), permission === 'platform:manage', permission);
  }
  assert.equal(can('WORKER', 'users:read'), false);
  assert.equal(can('WORKER', 'users:create'), false);
  assert.equal(can('WORKER', 'branches:read'), false);
  assert.equal(can('WORKER', 'branches:create'), false);
  for (const permission of ['categories:read', 'categories:create', 'categories:update', 'categories:delete']) {
    assert.equal(can('WORKER', permission), false, permission);
    assert.equal(can('ADMIN', permission), true, permission);
  }
});

// 1b. Esquemas de alta de usuarios, sucursales y tenants de plataforma
test('Esquemas bloquean escalada de roles y validan datos de alta', () => {
  assert.throws(() => userSchema.parse({ username: 'x', email: 'x@x.com', password: '123456', role: 'SUPERADMIN' }));
  assert.equal(userSchema.parse({ username: 'mesero', email: 'm@x.com', password: '123456' }).role, 'WORKER');
  assert.equal(branchSchema.parse({ name: 'Sede Norte' }).isActive, true);
  assert.equal(
    platformTenantSchema.parse({
      slug: 'Mi-Tienda', name: 'Mi Tienda', adminEmail: 'admin@x.com',
      adminUsername: 'admin', adminPassword: 'clave123',
    }).slug,
    'mi-tienda'
  );
  assert.throws(() => platformTenantSchema.parse({
    slug: 'slug inválido', name: 'X', adminEmail: 'a@x.com', adminUsername: 'a', adminPassword: 'clave123',
  }));
});

// 1c. Categorías normalizadas y producto con categoryId obligatorio
test('Esquemas de categoría y producto normalizan y exigen FK de categoría', () => {
  assert.deepEqual(categorySchema.parse({ name: '  Hamburguesas  ' }), {
    name: 'Hamburguesas', isAddition: false, isInventory: false, isActive: true,
  });
  assert.equal(categorySchema.parse({ name: 'Adiciones', isAddition: true }).isAddition, true);
  assert.throws(() => categorySchema.parse({ name: '   ' }));
  assert.throws(() => categorySchema.parse({ name: 'Extras', unknown: 1 }));
  assert.throws(() => productSchema.parse({ name: 'Pan', price: 1000, category: 'Hamburguesas' }));
  assert.equal(
    productSchema.parse({ name: 'Pan', price: 1000, categoryId: 3 }).categoryId,
    3
  );
});

// 1d. SPEC-0003: tipo de pedido Mixto válido en el contrato de ventas
test('ORDER_TYPES incluye MIXED como tipo de pedido válido', () => {
  assert.deepEqual(ORDER_TYPES, ['DINE_IN', 'TAKEAWAY', 'DELIVERY', 'MIXED']);
});

// 2. CapabilityRegistry: único punto de resolución por perfil + overrides
test('CapabilityRegistry resuelve perfiles y permite overrides', () => {
  assert.equal(CapabilityRegistry.resolve({ type: 'RESTAURANT' }).inventoryMode, 'RECIPE_FIRST_ELSE_DIRECT');
  assert.equal(CapabilityRegistry.resolve({ type: 'FRUVER' }).inventoryMode, 'DIRECT_ONLY');
  assert.equal(CapabilityRegistry.resolve({ type: 'FRUVER' }).usesTables, false);
  const overridden = CapabilityRegistry.resolve({ type: 'FRUVER', capabilities: { usesTables: true } });
  assert.equal(overridden.usesTables, true);
  assert.equal(overridden.inventoryMode, 'DIRECT_ONLY');
});

// 3. Aceptación: $50.000 efectivo sobre $38.500 -> cambio 11.500
test('Cobro en efectivo calcula cambio exacto', () => {
  assert.equal(calculateChange(38500, 50000, 'CASH'), 11500);
  assert.equal(calculateChange(38500, 38500, 'CASH'), 0);
  assert.equal(calculateChange(38500, 20000, 'CASH'), 0);
  assert.equal(calculateChange(38500, 50000, 'TRANSFER'), 0);
});

test('Totales incluyen adiciones y descuento; pagos mixtos validan suma', () => {
  const totals = calculateSaleTotals(
    [{ unitPrice: 18500, quantity: 2, additions: [{ price: 2000 }, { price: 1500 }] }],
    { discountPercent: 10 }
  );
  assert.equal(totals.subtotal, 44000);
  assert.equal(totals.discountAmount, 4400);
  assert.equal(totals.totalAmount, 39600);
  assert.deepEqual(splitPayments(39600, 'CASH'), [{ method: 'CASH', amount: 39600, reference: null }]);
  assert.throws(() => splitPayments(39600, 'MIXED'), /desglose/);
  assert.throws(() => splitPayments(39600, 'MIXED', [{ method: 'CASH', amount: 10000 }]), /no coincide/);
});

// 4. Estrategias de inventario: receta primero, si no directo; DIRECT_ONLY siempre directo
test('Inventario: receta primero si existe, si no stock directo', () => {
  const products = [
    {
      productId: 10, quantity: 2,
      product: {
        id: 10, name: 'Hamburguesa', stock: 5, typeUnity: 'und',
        ingredients: [
          { ingredientId: 1, quantity: 2, ingredient: { name: 'Pan', typeUnity: 'und', stock: 10 } },
          { ingredientId: 2, quantity: 1, ingredient: { name: 'Carne', typeUnity: 'und', stock: 2 } },
        ],
      },
    },
    {
      productId: 11, quantity: 3,
      product: { id: 11, name: 'Cerveza', stock: 10, typeUnity: 'und', hasDirectStock: true, ingredients: [] },
    },
  ];
  const { requirements, usesRecipe } = getInventoryStrategy('RECIPE_FIRST_ELSE_DIRECT')({ products });
  assert.equal(usesRecipe, true);
  assert.equal(requirements.length, 3);
  assert.deepEqual(
    requirements.map((r) => [r.targetType, r.required, r.available]),
    [['INGREDIENT', 4, 10], ['INGREDIENT', 2, 2], ['PRODUCT', 3, 10]]
  );

  const direct = getInventoryStrategy('DIRECT_ONLY')({ products });
  assert.equal(direct.usesRecipe, false);
  assert.deepEqual(direct.requirements.map((r) => [r.targetType, r.required]), [['PRODUCT', 2], ['PRODUCT', 3]]);
});

// SPEC-0023: sin receta, solo descuenta stock si hasDirectStock=true explícito
test('SPEC-0023: producto sin receta ni hasDirectStock no consume inventario', () => {
  const products = [
    {
      productId: 11, quantity: 2,
      product: { id: 11, name: 'Cerveza', stock: 10, typeUnity: 'und', hasDirectStock: true, ingredients: [] },
    },
    {
      productId: 12, quantity: 3,
      product: { id: 12, name: 'Maicito', stock: 0, typeUnity: 'und', hasDirectStock: false, ingredients: [] },
    },
  ];
  const { requirements } = getInventoryStrategy('RECIPE_FIRST_ELSE_DIRECT')({ products });
  assert.deepEqual(requirements.map((r) => [r.targetType, r.productId, r.required, r.available]),
    [['PRODUCT', 11, 2, 10]]);
  assert.equal(productSchema.parse({ name: 'Maicito', price: 5000, categoryId: 1 }).hasDirectStock, false);
});

// Helper: transacción simulada con rollback real ante excepción
function mockTransaction(initialState) {
  const state = structuredClone(initialState);
  const movements = [];
  const tx = {
    ingredient: {
      updateMany: async ({ where, data }) => {
        const row = state.ingredients.find((i) => i.id === where.id && i.tenantId === where.tenantId);
        if (!row || (where.stock?.gte != null && row.stock < where.stock.gte)) return { count: 0 };
        const stock = data.stock ?? data;
        row.stock = stock.decrement != null ? row.stock - stock.decrement : row.stock + (stock.increment ?? 0);
        return { count: 1 };
      },
    },
    product: {
      updateMany: async ({ where, data }) => {
        const row = state.products.find((p) => p.id === where.id && p.tenantId === where.tenantId);
        if (!row || (where.stock?.gte != null && row.stock < where.stock.gte)) return { count: 0 };
        const stock = data.stock ?? data;
        row.stock = stock.decrement != null ? row.stock - stock.decrement : row.stock + (stock.increment ?? 0);
        return { count: 1 };
      },
    },
    inventoryMovement: {
      create: async ({ data }) => {
        const movement = { id: movements.length + 1, ...data };
        movements.push(movement);
        return movement;
      },
    },
  };
  return {
    tx,
    state,
    movements,
    async run(fn) {
      const snapshot = structuredClone(state);
      try {
        return await fn(tx);
      } catch (error) {
        Object.assign(state, snapshot);
        movements.length = 0;
        throw error;
      }
    },
  };
}

// 5. Aceptación: receta de hamburguesa x2 revierte todo si falta un ingrediente (BLOCK)
test('BLOCK revierte la transacción completa si falta stock de receta', async () => {
  const db = mockTransaction({
    ingredients: [
      { id: 1, tenantId: 1, name: 'Pan', stock: 10 },
      { id: 2, tenantId: 1, name: 'Carne', stock: 1 },
    ],
    products: [],
  });
  const requirements = [
    { targetType: 'INGREDIENT', ingredientId: 1, name: 'Pan', unit: 'und', required: 4, available: 10 },
    { targetType: 'INGREDIENT', ingredientId: 2, name: 'Carne', unit: 'und', required: 2, available: 1 },
  ];

  await assert.rejects(
    () => db.run(() => applyStockChanges(db.tx, ctx, requirements, {
      policy: 'BLOCK', reference: 'SALE:99', saleId: 99,
    })),
    (err) => err.status === 409 && /Carne/.test(err.message)
  );

  assert.equal(db.state.ingredients[0].stock, 10, 'El pan descontado debe revertirse');
  assert.equal(db.state.ingredients[1].stock, 1);
  assert.equal(db.movements.length, 0, 'No debe quedar movimiento huérfano');
});

test('CLAMP_ZERO descuenta hasta 0 y emite alerta explícita', async () => {
  const db = mockTransaction({
    ingredients: [{ id: 2, tenantId: 1, name: 'Carne', stock: 1 }],
    products: [],
  });
  const result = await db.run(() => applyStockChanges(db.tx, { ...ctx, stockZeroPolicy: 'CLAMP_ZERO' }, [
    { targetType: 'INGREDIENT', ingredientId: 2, name: 'Carne', unit: 'und', required: 2, available: 1 },
  ], { policy: 'CLAMP_ZERO', reference: 'SALE:100', saleId: 100 }));

  assert.equal(db.state.ingredients[0].stock, 0);
  assert.equal(result.warnings.length, 1);
  assert.match(result.warnings[0], /tope en 0/);
  assert.equal(result.movements[0].delta, -1);
});

// 6. Anulación: repone con auditoría SALE_REVERSAL / VOID_SALE:<id>
test('Anulación repone stock con movimiento SALE_REVERSAL trazable', async () => {
  const db = mockTransaction({
    ingredients: [{ id: 2, tenantId: 1, name: 'Carne', stock: 3 }],
    products: [],
  });
  const result = await db.run(() => applyStockChanges(db.tx, ctx, [
    { targetType: 'INGREDIENT', ingredientId: 2, name: 'Carne', unit: 'und', required: 2, available: 3 },
  ], { direction: 'REVERSE', reference: 'VOID_SALE:55', saleId: 55 }));

  assert.equal(db.state.ingredients[0].stock, 5);
  assert.equal(result.movements[0].type, 'SALE_REVERSAL');
  assert.equal(result.movements[0].reference, 'VOID_SALE:55');
  assert.equal(result.movements[0].delta, 2);
  assert.equal(result.movements[0].stockAfter, 5);
});

// 7. Defensa en profundidad: Prisma tenant guard
test('Tenant guard inyecta/valida tenantId y bloquea acceso cruzado', () => {
  const scope = { tenantId: 4, branchId: 9 };
  runWithTenant(scope, () => {
    const injected = enforceTenantScope('Product', 'findMany', { where: { name: 'Cerveza' } });
    assert.equal(injected.where.tenantId, 4);

    const categoryInjected = enforceTenantScope('Category', 'create', { data: { tenantId: 4, name: 'Adiciones' } });
    assert.equal(categoryInjected.data.tenantId, 4);
    assert.throws(
      () => enforceTenantScope('Category', 'create', { data: { name: 'Adiciones' } }),
      /Creación sin ámbito de empresa/
    );
    assert.throws(
      () => enforceTenantScope('Category', 'findMany', { where: { tenantId: 5 } }),
      /Acceso entre empresas bloqueado/
    );

    const branchInjected = enforceTenantScope('Sale', 'findMany', { where: {} });
    assert.equal(branchInjected.where.tenantId, 4);
    assert.equal(branchInjected.where.branchId, 9);

    assert.throws(
      () => enforceTenantScope('Product', 'findMany', { where: { tenantId: 5 } }),
      /Acceso entre empresas bloqueado/
    );
    assert.throws(
      () => enforceTenantScope('Product', 'create', { data: { name: 'X' } }),
      /Creación sin ámbito de empresa/
    );
    assert.throws(
      () => enforceTenantScope('Product', 'delete', { where: { id: 10 } }),
      /Operación sin ámbito de empresa/
    );
    assert.deepEqual(
      enforceTenantScope('Tenant', 'findUnique', { where: { id: 4 } }),
      { where: { id: 4 } }
    );
  });
});

// 8. Ticket + WhatsApp
test('Ticket y enlace WhatsApp incluyen total y cambio', () => {
  const sale = { id: 42, subtotal: 38500, totalAmount: 38500, paymentType: 'CASH', cashReceived: 50000, changeAmount: 11500 };
  const text = formatTicket({
    sale,
    products: [{ quantity: 1, unitPrice: 38500, additions: [], product: { name: 'Hamburguesa' } }],
    branch: { name: 'Principal' },
    tenant: { name: 'Hierba Mala', nit: '900.123.456-7' },
  });
  assert.match(text, /Venta #42/);
  assert.match(text, /Total: \$38500/);
  assert.match(text, /Cambio: \$11500/);
  const url = buildWhatsAppLink({ sale, products: [], branch: {}, tenant: {}, phone: '+57 300 111 2222' });
  assert.ok(url.startsWith('https://wa.me/573001112222?text='));
});

test('Ticket muestra domicilio informativo sin alterar el total', () => {
  const sale = { id: 7, subtotal: 20000, totalAmount: 20000, paymentType: 'CASH', orderType: 'DELIVERY', deliveryFee: 5000 };
  const text = formatTicket({
    sale,
    products: [{ quantity: 1, unitPrice: 20000, additions: [], product: { name: 'Arepa' } }],
    branch: { name: 'Principal' },
    tenant: { name: 'Hierba Mala' },
  });
  assert.match(text, /Total: \$20000/);
  assert.match(text, /Domicilio \(no incluido\): \$5000/);
  assert.doesNotMatch(text, /Total: \$25000/);
});

// 9. SPEC-0005: contraste del texto sobre el color de acento
test('accentInkFor elige tinta legible según luminancia del acento', () => {
  assert.equal(accentInkFor('#FEDB71'), '#140F1F');
  assert.equal(accentInkFor('#FFFFFF'), '#140F1F');
  assert.equal(accentInkFor('#2563EB'), '#FFFFFF');
  assert.equal(accentInkFor('#6D4C41'), '#FFFFFF');
  assert.equal(accentInkFor('#140F1F'), '#FFFFFF');
  assert.equal(accentInkFor('invalido'), '#140F1F');
});

// 10. SPEC-0006 / SPEC-0007: día operativo 05:00–05:00 en APP_TIMEZONE, promedios móviles y variación
test('Día operativo 05:00–05:00 en America/Bogota asigna madrugada al día anterior', () => {
  const before5 = new Date('2026-12-28T03:30:00-05:00'); // 08:30 UTC
  const at5 = new Date('2026-12-28T05:00:00-05:00'); // 10:00 UTC exactos
  const beforeMidnight = new Date('2026-12-28T23:59:59-05:00'); // 2026-12-29T04:59:59Z
  assert.equal(businessDayKey(before5), '2026-12-27');
  assert.equal(businessDayStart(before5).toISOString(), '2026-12-27T10:00:00.000Z');
  assert.equal(businessDayEnd(before5).toISOString(), '2026-12-28T10:00:00.000Z');
  assert.equal(businessDayKey(at5), '2026-12-28');
  assert.equal(businessDayStart(at5).toISOString(), '2026-12-28T10:00:00.000Z');
  assert.equal(businessDayKey(beforeMidnight), '2026-12-28');
});

test('Rangos por clave YYYY-MM-DD y suma de días sin depender de zona local', () => {
  const { start, endExclusive } = businessDayRangeFromKey('2026-12-27');
  assert.equal(start.toISOString(), '2026-12-27T10:00:00.000Z');
  assert.equal(endExclusive.toISOString(), '2026-12-28T10:00:00.000Z');
  assert.equal(businessDayStartFromKey('2027-01-01').toISOString(), '2027-01-01T10:00:00.000Z');
  assert.equal(addDaysToKey('2026-12-31', 1), '2027-01-01');
  assert.equal(addDaysToKey('2026-03-01', -1), '2026-02-28');
  assert.throws(() => businessDayRangeFromKey('2026-02-31'), RangeError);
});

test('SPEC-0007: helpers de día operativo son idénticos con proceso en UTC, UTC+14 y UTC-5', async () => {
  const { spawnSync } = await import('node:child_process');
  const moduleUrl = new URL('../src/lib/business-day.js', import.meta.url).href;
  const script = `
    const m = await import(${JSON.stringify(moduleUrl)});
    const instants = [
      '2026-12-28T04:59:59-05:00',
      '2026-12-28T05:00:00-05:00',
      '2026-12-28T23:30:00-05:00',
      '2026-12-29T03:00:00-05:00',
    ];
    console.log(JSON.stringify(instants.map((iso) => {
      const d = new Date(iso);
      return [m.businessDayKey(d), m.businessDayStart(d).toISOString(), m.businessDayEnd(d).toISOString()];
    })));
  `;
  const runWithTz = (tz) => {
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
      env: { ...process.env, TZ: tz, APP_TIMEZONE: 'America/Bogota' },
      encoding: 'utf8',
    });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout.trim());
  };
  const utc = runWithTz('UTC');
  assert.deepEqual(utc, runWithTz('Pacific/Kiritimati'));
  assert.deepEqual(utc, runWithTz('America/Bogota'));
  assert.deepEqual(utc[0], ['2026-12-27', '2026-12-27T10:00:00.000Z', '2026-12-28T10:00:00.000Z']);
  assert.deepEqual(utc[1], ['2026-12-28', '2026-12-28T10:00:00.000Z', '2026-12-29T10:00:00.000Z']);
});

test('Promedio móvil con ventanas 3/7/14 y variación sin división por cero', () => {
  assert.deepEqual(movingAverage([10, 20, 30, 40], 3), [null, null, 20, 30]);
  assert.equal(variationPercent(120, 100), 20);
  assert.equal(variationPercent(80, 100), -20);
  assert.equal(variationPercent(100, 0), null);
  assert.equal(variationPercent(null, 100), null);
});

// 11. SPEC-0008: mesa / referencia según tipo de pedido e impresión
test('SPEC-0008: mesa obligatoria en En mesa/Mixto, oculta en Domicilio, prefijo en Para llevar', () => {
  assert.deepEqual(normalizeTableReference({ orderType: 'DINE_IN', table: '' }), {
    value: '', error: 'El número de mesa es obligatorio',
  });
  assert.deepEqual(normalizeTableReference({ orderType: 'MIXED', table: '  ' }), {
    value: '', error: 'El número de mesa es obligatorio',
  });
  assert.equal(normalizeTableReference({ orderType: 'DINE_IN', table: ' 4 ' }).value, '4');
  assert.equal(normalizeTableReference({ orderType: 'MIXED', table: '4' }).value, '4');
  assert.equal(normalizeTableReference({ orderType: 'DINE_IN', table: '4', usesTables: false }).value, '');
  assert.equal(normalizeTableReference({ orderType: 'DELIVERY', table: '4' }).value, '');
  assert.equal(normalizeTableReference({ orderType: 'TAKEAWAY', table: '' }).value, 'Para llevar');
  assert.equal(
    normalizeTableReference({ orderType: 'TAKEAWAY', table: 'señor chaqueta roja' }).value,
    'Para llevar señor chaqueta roja'
  );
  assert.equal(
    normalizeTableReference({ orderType: 'TAKEAWAY', table: 'para llevar señor chaqueta roja' }).value,
    'Para llevar señor chaqueta roja'
  );
  assert.equal(
    tableInputValue({ orderType: 'TAKEAWAY', table: 'Para llevar señor chaqueta roja' }),
    'señor chaqueta roja'
  );
  assert.ok(normalizeTableReference({ orderType: 'DINE_IN', table: 'x'.repeat(121) }).error);

  const sale = { id: 7, table: 'Para llevar señor chaqueta roja', orderType: 'TAKEAWAY' };
  const comanda = formatComanda({ sale, products: [], branch: {}, tenant: {} });
  const ticket = formatTicket({ sale, products: [], branch: {}, tenant: {} });
  assert.match(comanda, /Para llevar señor chaqueta roja/);
  assert.match(ticket, /Para llevar señor chaqueta roja/);
  assert.doesNotMatch(ticket, /Mesa: Para llevar/);
  assert.equal(formatTableLine('4'), 'Mesa: 4');
  assert.equal(formatTableLine(''), '');
});

// 12. SPEC-0008: agrupación de variantes por categoría
test('SPEC-0008: resumen agrupado por categorías y separado por adiciones/observación', () => {
  const burgerLine = (id, quantity, additions = [], observation = null) => ({
    id,
    productId: 11,
    quantity,
    unitPrice: 18500,
    observation,
    additions,
    product: { id: 11, name: 'Hamburguesa Clásica', category: 'Hamburguesas' },
  });
  const products = [
    burgerLine(1, 1),
    burgerLine(2, 1),
    burgerLine(3, 1),
    burgerLine(4, 1, [{ name: 'Queso extra', price: 750 }], 'sin cebolla'),
    burgerLine(5, 2, [{ name: 'Queso extra', price: 750 }], 'sin cebolla'),
    {
      id: 6, productId: 12, quantity: 1, unitPrice: 6500, observation: null, additions: [],
      product: { id: 12, name: 'Cerveza Nacional', category: 'Cervezas' },
    },
  ];
  const categories = groupSaleProductsByCategory(products);
  assert.deepEqual(categories.map((c) => c.category), ['Cervezas', 'Hamburguesas']);
  const burgerLines = categories[1].lines;
  assert.equal(burgerLines.length, 2, 'Solo dos variantes: simple y con adición/observación');
  assert.equal(burgerLines[0].quantity, 3);
  assert.equal(burgerLines[0].lineTotal, 55500);
  assert.equal(burgerLines[1].quantity, 3);
  assert.equal(burgerLines[1].lineTotal, 57750);
  assert.equal(burgerLines[1].additions[0].name, 'Queso extra');
  assert.equal(burgerLines[1].observation, 'sin cebolla');
  assert.equal(groupSaleProducts(products).length, 3);
});

// 13. SPEC-0008: formato visual de miles y autocompletado de transferencia
test('SPEC-0008: puntos de miles visuales, entero puro y autocompletado que respeta datáfono', () => {
  assert.equal(formatThousands('50000'), '50.000');
  assert.equal(formatThousands('50.000'), '50.000');
  assert.equal(formatThousands(''), '');
  assert.equal(parseThousands('50.000'), 50000);
  assert.equal(parseThousands('1.250.500'), 1250500);

  assert.equal(autofillTransfer({ total: 100000, cash: 30000, card: 20000 }), 50000);
  assert.equal(autofillTransfer({ total: 100000, cash: 90000, card: 20000 }), 0);
  assert.equal(autofillTransfer({ total: 100000, cash: '', card: '' }), 100000);
});

// 14. SPEC-0009: copiar cuenta (solo dígitos), cifrado de secretos y firma Cloudinary
test('SPEC-0009: cuentas solo dígitos, secreto cifrado y firma/URL de Cloudinary', () => {
  assert.equal(extractAccountDigits('Bancolombia 123-456 789'), '123456789');
  assert.equal(extractAccountDigits('NIT 900.123.456-7'), '9001234567');
  assert.equal(extractAccountDigits('Sin número'), '');
  assert.equal(extractAccountDigits(null), '');

  const previousSecret = process.env.NEXTAUTH_SECRET;
  process.env.NEXTAUTH_SECRET = 'clave-prueba-spec-0009';
  try {
    const sealed = encryptSecret('wkeu29-dvryxM5nCoD8HS43IkdM');
    assert.ok(isEncryptedSecret(sealed));
    assert.notEqual(sealed, 'wkeu29-dvryxM5nCoD8HS43IkdM');
    assert.equal(decryptSecret(sealed), 'wkeu29-dvryxM5nCoD8HS43IkdM');
    assert.equal(encryptSecret(sealed), sealed, 'No cifra dos veces');
    assert.equal(decryptSecret('texto-plano'), null);
    assert.equal(decryptSecret(sealed.slice(0, -2) + 'XX'), null, 'Tag inválido no devuelve secreto');

    // Vectores oficiales de Cloudinary (SHA-1 del string ordenado + api secret).
    assert.equal(
      signCloudinaryParams({ timestamp: 1315060510 }, 'abcd'),
      'a21ad0f63beb4de2e5575204b79ab90bffb02c10'
    );
    assert.equal(
      signCloudinaryParams({
        eager: 'w_400,h_300,c_pad|w_260,h_200,c_crop',
        public_id: 'sample_image',
        timestamp: 1315060510,
        file: 'IGNORAR', cloud_name: 'demo', resource_type: 'image', api_key: '1234',
      }, 'abcd'),
      'bfd09f95f331f558cbd1320e67aa8d488770583e'
    );
  } finally {
    if (previousSecret === undefined) delete process.env.NEXTAUTH_SECRET;
    else process.env.NEXTAUTH_SECRET = previousSecret;
  }

  const url = 'https://res.cloudinary.com/demo-cloud/image/upload/v1735476000/posant/tenant-1/providers/receipt-abc.jpg';
  assert.equal(publicIdFromCloudinaryUrl(url, 'demo-cloud'), 'posant/tenant-1/providers/receipt-abc');
  assert.equal(publicIdFromCloudinaryUrl(url, 'otro-cloud'), null);
  assert.equal(isCloudinaryImageUrl(url, 'demo-cloud'), true);
  assert.equal(parseReceiptImage(url, 'demo-cloud').kind, 'url');
  assert.throws(() => parseReceiptImage('https://evil.example/x.jpg', 'demo-cloud'), /Imagen inválida/);
  assert.throws(() => parseReceiptImage('data:image/svg+xml;base64,PHN2Zz4=', 'demo-cloud'), /Imagen inválida/);
  const png = parseReceiptImage('data:image/png;base64,iVBORw0KGgo=', 'demo-cloud');
  assert.equal(png.kind, 'data');
  assert.equal(png.mime, 'image/png');
});

test('SPEC-0009: prueba de conexión acepta ausencia de archivo y rechaza firma inválida', async () => {
  const originalFetch = globalThis.fetch;
  const config = { cloudName: 'demo', apiKey: '1234', apiSecret: 'abcd', folder: 'posant/tenant-1/providers' };
  try {
    globalThis.fetch = async () => ({
      ok: false,
      json: async () => ({ error: { message: 'Missing required parameter - file' } }),
    });
    assert.equal(await testCloudinaryConfig(config), true);

    globalThis.fetch = async () => ({
      ok: false,
      json: async () => ({ error: { message: 'Invalid Signature abc. String to sign - \'timestamp=1\'' } }),
    });
    await assert.rejects(() => testCloudinaryConfig(config), /Invalid Signature/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

// 15. SPEC-0009: configuración declarativa de navegación, juegos y copia de cuenta
test('SPEC-0009: BottomNav Ventas del día · (+) · Más, Inventario en Más y config declarativa', () => {
  assert.deepEqual(NAV_ITEMS.map((i) => [i.href, i.label, i.center ?? false]), [
    ['/sales', 'Ventas del día', false],
    ['/pos', 'Ventas', true],
    ['/more', 'Más', false],
  ]);
  assert.equal(NAV_ITEMS[1].icon, 'Plus');
  assert.ok(MORE_ITEMS.some((i) => i.href === '/inventory' && i.permission === 'inventory:read'));
  assert.ok(!MORE_ITEMS.some((i) => i.href === '/sales'), 'Ventas del día ya está en la barra inferior');
  assert.deepEqual(getEntity('games').defaultOrder, { name: 'asc' });
  assert.deepEqual(getEntity('providers').copyAction, { field: 'accountNumber', digitsOnly: true });
});

// 16. SPEC-0010: categorías de inventario, origen por proveedor y unidades compartidas
test('SPEC-0010: configuración declarativa de inventario, esquemas y unidades', () => {
  assert.ok(MORE_ITEMS.some((i) => i.href === '/inventory-categories' && i.permission === 'categories:read'));
  assert.deepEqual(getEntity('inventoryCategories').fixedWhere, { isInventory: true });
  assert.deepEqual(getEntity('inventoryCategories').defaultData, { isInventory: true });
  assert.equal(getEntity('ingredients').serialize({ name: 'Lechuga', provider: { name: 'D1' }, origin: 'Viejo' }).origin, 'D1');
  assert.equal(getEntity('ingredients').fields.find((f) => f.name === 'providerId').type, 'searchSelect');
  assert.equal(getEntity('ingredients').fields.find((f) => f.name === 'categoryId').type, 'searchSelect');
  assert.equal(getEntity('products').fields.find((f) => f.name === 'inventoryCategoryId').type, 'searchSelect');
  assert.deepEqual(getEntity('products').fieldOptions.typeUnity, UNIT_OPTIONS.map((u) => ({ value: u, label: u })));
  assert.equal(ingredientSchema.parse({
    name: 'Lechuga', categoryId: 2, providerId: 5, typeUnity: 'kg',
  }).categoryId, 2);
  assert.throws(() => ingredientSchema.parse({ name: 'Lechuga', categoryId: 2, providerId: 5, typeUnity: ' huevos ' }));
  assert.throws(() => ingredientSchema.parse({ name: 'Lechuga', providerId: 5 }));
  assert.equal(productSchema.parse({
    name: 'Cerveza', price: 6000, categoryId: 1, inventoryCategoryId: 4, typeUnity: 'botella',
  }).inventoryCategoryId, 4);
  assert.throws(() => productSchema.parse({
    name: 'Cerveza', price: 6000, categoryId: 1, typeUnity: 'docena',
  }));
});

// 17. SPEC-0010: cantidades absolutas = enteros, decimales o 0 (nunca texto ni negativos)
test('SPEC-0010: parseStockQuantity acepta enteros, decimales y 0 con . o ,', () => {
  assert.equal(parseStockQuantity('0').value, 0);
  assert.equal(parseStockQuantity('12').value, 12);
  assert.equal(parseStockQuantity('2.5').value, 2.5);
  assert.equal(parseStockQuantity(' 2,5 ').value, 2.5);
  assert.equal(parseStockQuantity(3.25).value, 3.25);
  assert.equal(parseStockQuantity('0,75').value, 0.75);
  for (const invalid of ['insuficiente', '-1', '-0.5', '', 'abc', '1e3', '1.2.3', '1,2,3', NaN, -2, {}, null]) {
    assert.equal(parseStockQuantity(invalid).ok, false, `Debe rechazar ${String(invalid)}`);
  }
});

// 18. SPEC-0010: agrupación del log de kardex por groupId / venta
test('SPEC-0010: movementGroupWhere agrupa por grupo, venta o movimiento', () => {
  assert.deepEqual(movementGroupWhere({ id: 3, groupId: 'g-1', reference: 'SALE:9', saleId: 9 }), { groupId: 'g-1' });
  assert.deepEqual(movementGroupWhere({ id: 3, groupId: null, reference: 'SALE:9', saleId: 9 }), { reference: 'SALE:9' });
  assert.deepEqual(movementGroupWhere({ id: 3, groupId: null, reference: null, saleId: 9 }), { saleId: 9 });
  assert.deepEqual(movementGroupWhere({ id: 3, groupId: null, reference: 'BULK_ADJUST:MANUAL', saleId: null }), { id: 3 });
});

// 19. SPEC-0011: edad relativa corta en lugar de fecha/hora larga
test('SPEC-0011: formatRelativeAge devuelve (hoy), (1 día) o (N días)', () => {
  const now = new Date('2026-12-30T12:00:00.000Z').getTime();
  const hoursAgo = (h) => new Date(now - h * 3600000).toISOString();
  assert.equal(formatRelativeAge(hoursAgo(2), now), '(hoy)');
  assert.equal(formatRelativeAge(hoursAgo(23), now), '(hoy)');
  assert.equal(formatRelativeAge(hoursAgo(25), now), '(1 día)');
  assert.equal(formatRelativeAge(hoursAgo(47), now), '(1 día)');
  assert.equal(formatRelativeAge(hoursAgo(10 * 24 + 1), now), '(10 días)');
  assert.equal(formatRelativeAge(null, now), '—');
  assert.equal(formatRelativeAge('no-fecha', now), '—');
  assert.equal(formatRelativeAge(new Date(now + 3600000).toISOString(), now), '(hoy)');
});

// 20. SPEC-0012: actualizaciones masivas colapsadas en un renglón con título agrupador
test('SPEC-0012: groupMovementRows colapsa BULK_ADJUST y respeta fechas civiles en APP_TIMEZONE', () => {
  const base = { type: 'ADJUSTMENT', createdBy: { username: 'admin' }, createdAt: new Date('2026-12-30T15:00:00Z') };
  const rows = [
    { ...base, id: 3, groupId: 'g-1', reference: 'BULK_ADJUST:Conteo de inventario', targetName: 'Pan', delta: -2 },
    { ...base, id: 2, groupId: 'g-1', reference: 'BULK_ADJUST:Conteo de inventario', targetName: 'Lechuga', delta: 3 },
    { ...base, id: 1, reference: 'SALE:55', targetName: 'Cerveza', delta: -1 },
  ];
  const grouped = groupMovementRows(rows);
  assert.equal(grouped.length, 2);
  assert.equal(grouped[0].isGroup, true);
  assert.equal(grouped[0].id, 3);
  assert.equal(grouped[0].title, 'Conteo de inventario');
  assert.equal(grouped[0].itemCount, 2);
  assert.equal(grouped[0].type, 'BULK_ADJUST');
  assert.equal(grouped[1].isGroup, false);
  assert.equal(grouped[1].title, 'Cerveza');
  assert.equal(grouped[1].itemCount, 1);
  const range = calendarDayRangeFromKey('2026-12-30');
  assert.equal(range.start.toISOString(), '2026-12-30T05:00:00.000Z');
  assert.equal(range.endExclusive.toISOString(), '2026-12-31T05:00:00.000Z');
});

// 21. SPEC-0013: programación semanal en APP_TIMEZONE y claves VAPID
test('SPEC-0013: repetición semanal conserva hora local y parsea datetime-local en APP_TIMEZONE', () => {
  const scheduled = parseAlertTime('2026-12-30T15:30');
  assert.equal(scheduled.toISOString(), '2026-12-30T20:30:00.000Z');
  assert.equal(formatDateTimeLocalInAppZone(scheduled), '2026-12-30T15:30');
  assert.equal(parseAlertTime('2026-12-30T20:30:00.000Z').toISOString(), '2026-12-30T20:30:00.000Z');
  const next = advanceWeeklyUntilFuture(scheduled, new Date('2026-12-30T21:00:00.000Z'));
  assert.equal(formatDateTimeLocalInAppZone(next), '2027-01-06T15:30');
  const lagging = advanceWeeklyUntilFuture(scheduled, new Date('2027-01-20T21:00:00.000Z'));
  assert.equal(formatDateTimeLocalInAppZone(lagging), '2027-01-27T15:30');
  assert.equal(urlBase64ToUint8Array('AQID').length, 3);
  assert.deepEqual([...urlBase64ToUint8Array('AQID')], [1, 2, 3]);
});

// 22. SPEC-0014: lectura y parseo de transferencias bancarias desde correo HTML/texto
test('SPEC-0014: parsea transferencias de Bancolombia (HTML, es-CO, hora APP_TIMEZONE) y limita a 5', () => {
  const html = `<html><body><table>
    <tr><td>Recibimos una transferencia de</td><td>MARÍA CAMILA RESTREPO</td></tr>
    <tr><td>Valor</td><td>$ 1.234.567</td></tr>
    <tr><td>Fecha y hora</td><td>30/12/2026 a las 3:20 p. m.</td></tr>
  </table></body></html>`;
  assert.match(htmlToPlainText(html), /MARÍA CAMILA RESTREPO/);
  assert.equal(parseTransferAmount('Valor: $ 1.234.567,00'), 1234567);
  assert.equal(parseTransferAmount('Valor: $123,456.00'), 123456);
  assert.equal(parseTransferAmount('Sin monto'), null);
  assert.equal(
    parseTransferTimestamp('Fecha y hora: 30/12/2026 a las 3:20 p. m.'),
    '2026-12-30T20:20:00.000Z'
  );
  assert.equal(detectTransferSource('alertasynotificaciones@an.notificacionesbancolombia.com'), 'Bancolombia');
  assert.equal(detectTransferSource('Aviso Nequi'), 'Nequi');
  assert.equal(detectTransferSource('Cuenta Super'), 'Super');
  assert.equal(detectTransferSource('Banco desconocido'), null);

  const parsed = parseTransferEmail({
    uid: 101,
    subject: 'Transferencia recibida',
    from: 'Bancolombia <alertasynotificaciones@an.notificacionesbancolombia.com>',
    date: 'Wed, 30 Dec 2026 20:21:00 +0000',
    html,
  });
  assert.deepEqual(parsed, {
    uid: '101',
    senderName: 'MARÍA CAMILA RESTREPO',
    amount: 1234567,
    transferredAt: '2026-12-30T20:20:00.000Z',
    source: 'Bancolombia',
    subject: 'Transferencia recibida',
  });
  assert.equal(parseTransferEmail({ uid: 1, subject: 'Promoción', text: 'Abril $ 100.000' }), null);

  const make = (i) => ({
    uid: i,
    subject: 'Recibo de transferencia',
    from: 'Sin banco <notificaciones@ejemplo.com>',
    text: `Transferencia de PERSONA ${i} por $ ${1000 + i}\nFecha: 30/12/2026 a las ${String(8 + i).padStart(2, '0')}:00 a. m.`,
  });
  const items = extractRecentTransfers([make(1), make(2), make(1), ...Array.from({ length: 7 }, (_, k) => make(k + 3))], { limit: 5 });
  assert.equal(items.length, 5);
  assert.equal(items[0].senderName, 'PERSONA 9');
  assert.equal(items[0].source, null);
  assert.equal(new Set(items.map((x) => x.uid)).size, 5);

  // Formato real de Bancolombia (QR / llaves), con entidades HTML y hora 24h
  const realHtml = '<html><body><p>&iexcl;Listo!<br>Todo sali&oacute; bien con tus movimientos</p>'
    + '<p>Bancolombia: Hierba Mala Gastroba, recibiste un pago de JOS&Eacute; ANDR&Eacute;S P&Eacute;REZ por $22,000.00 '
    + 'en tu cuenta *8997 conectado a la llave 0072975642 el 30/12/2026 a las 00:13. Con codigo QR es facil y de una.</p>'
    + '</body></html>';
  const real = parseTransferEmail({
    uid: 47766,
    subject: 'Alertas y Notificaciones',
    from: 'alertasynotificaciones@ayn.notificacionesbancolombia.com',
    date: 'Wed, 30 Dec 2026 05:13:50 +0000',
    html: realHtml,
  });
  assert.deepEqual(real, {
    uid: '47766',
    senderName: 'JOSÉ ANDRÉS PÉREZ',
    amount: 22000,
    transferredAt: '2026-12-30T05:13:00.000Z',
    source: 'Bancolombia',
    subject: 'Alertas y Notificaciones',
  });
});

// 21. SPEC-0016: agrupación por categorías en Productos e Ingredientes
test('SPEC-0016: groupItemsByCategory agrupa, ordena en español y deja Sin categoría al final', () => {
  assert.deepEqual(groupItemsByCategory([]), []);

  const items = [
    { id: 1, name: 'Poker', category: 'Cerveza Nacional' },
    { id: 2, name: 'Limón', category: '' },
    { id: 3, name: 'Aguila', category: 'Cerveza Nacional' },
    { id: 4, name: 'Asado de tira', category: 'Asados' },
    { id: 5, name: 'Agua', category: null },
    { id: 6, name: 'Bistec', category: { name: 'Asados' } },
  ];
  const groups = groupItemsByCategory(items, { key: 'category', emptyLabel: 'Sin categoría' });
  assert.deepEqual(
    groups.map((g) => ({ name: g.name, items: g.items.map((i) => i.name) })),
    [
      { name: 'Asados', items: ['Asado de tira', 'Bistec'] },
      { name: 'Cerveza Nacional', items: ['Aguila', 'Poker'] },
      { name: 'Sin categoría', items: ['Agua', 'Limón'] },
    ]
  );

  const productsCfg = getEntity('products');
  const ingredientsCfg = getEntity('ingredients');
  assert.deepEqual(productsCfg.groupBy, { key: 'category', emptyLabel: 'Sin categoría' });
  assert.deepEqual(ingredientsCfg.groupBy, { key: 'category', emptyLabel: 'Sin categoría' });
  assert.deepEqual(productsCfg.defaultOrder, { name: 'asc' });
  assert.deepEqual(ingredientsCfg.defaultOrder, { name: 'asc' });
});

test('SPEC-0020: productSchema acepta preparationRecipe y entity config expone showRecipe', () => {
  const parsed = productSchema.parse({
    name: 'Hamburguesa', price: 1000, categoryId: 1,
    preparationRecipe: 'Asar la carne 3 min por lado y montar con pan y salsa.',
  });
  assert.equal(parsed.preparationRecipe, 'Asar la carne 3 min por lado y montar con pan y salsa.');
  assert.equal(getEntity('products').showRecipe, true);
});

test('SPEC-0022: calculateStaffSaleTotals descuenta solo base de productos no exentos (nunca adiciones)', () => {
  const items = [
    { unitPrice: 1000, quantity: 2, isStaffDiscountExempt: false, additions: [{ price: 200 }] },
    { unitPrice: 500, quantity: 1, isStaffDiscountExempt: true, additions: [{ price: 100 }] },
  ];
  // subtotal = 2*(1000+200) + (500+100) = 3000 ; base descontable = 2000
  const totals = calculateStaffSaleTotals(items, { discountPercent: 20 });
  assert.equal(totals.subtotal, 3000);
  assert.equal(totals.discountBase, 2000);
  assert.equal(totals.discountAmount, 400);
  assert.equal(totals.totalAmount, 2600);
});

test('SPEC-0022: RBAC de deudas de personal', () => {
  assert.deepEqual(PERMISSIONS['staff:read'], ['ADMIN', 'WORKER']);
  assert.deepEqual(PERMISSIONS['staff:pay'], ['ADMIN']);
  assert.equal(can('WORKER', 'staff:pay'), false);
  assert.equal(can('ADMIN', 'staff:pay'), true);
  assert.ok(MORE_ITEMS.some((i) => i.href === '/staff-debts' && i.permission === 'staff:read'));
});

test('SPEC-0024: exención de descuento de personal expuesta en formulario y listado de productos', () => {
  const products = getEntity('products');
  assert.ok(products.fields.some((f) => f.name === 'isStaffDiscountExempt' && f.type === 'boolean' && f.default === false));
  assert.ok(products.columns.some((c) => c.key === 'isStaffDiscountExempt'));
  assert.equal(productSchema.parse({ name: 'Exento', price: 1000, categoryId: 1 }).isStaffDiscountExempt, false);
});

test('SPEC-0025: categoría de inventario y stock propio solo con stock directo en la configuración', () => {
  const products = getEntity('products');
  const fieldNames = products.fields.map((f) => f.name);
  assert.ok(fieldNames.includes('hasDirectStock'));
  assert.ok(fieldNames.includes('inventoryCategoryId'));
  assert.ok(fieldNames.includes('stock'));
  assert.ok(!fieldNames.includes('rappiPrice'));
});

test('SPEC-0026: precio Rappi calculado y nunca editable por esquema o configuración', () => {
  assert.equal(calculateRappiPrice(10000), 13500);
  assert.equal(calculateRappiPrice(10000, 20), 12000);
  assert.equal(calculateRappiPrice(15500, 35), 20925);
  assert.ok(!('rappiPrice' in productSchema.shape), 'productSchema no acepta rappiPrice del cliente');
  const products = getEntity('products');
  assert.ok(!products.fields.some((f) => f.name === 'rappiPrice'));
  assert.ok(products.columns.some((c) => c.key === 'rappiPrice' && c.label.includes('calc.')));
});
