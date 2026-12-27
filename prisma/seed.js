require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

async function seedTenant({ slug, name, type, nit, adminPassword }) {
  const tenant = await prisma.tenant.upsert({
    where: { slug },
    update: {},
    create: { slug, name, type, nit, themeMode: 'LIGHT', primaryColor: '#FEDB71', stockZeroPolicy: 'BLOCK' },
  });

  const branch =
    (await prisma.branch.findFirst({ where: { tenantId: tenant.id } })) ??
    (await prisma.branch.create({
      data: { tenantId: tenant.id, name: 'Sede Principal', address: 'Centro', phone: '300 000 0000' },
    }));

  const admin = await prisma.user.upsert({
    where: { tenantId_email: { tenantId: tenant.id, email: 'admin@posant.demo' } },
    update: { password: await bcrypt.hash(adminPassword, 10), role: 'ADMIN', defaultBranchId: branch.id },
    create: {
      tenantId: tenant.id,
      defaultBranchId: branch.id,
      email: 'admin@posant.demo',
      username: 'admin',
      password: await bcrypt.hash(adminPassword, 10),
      role: 'ADMIN',
    },
  });

  await prisma.user.upsert({
    where: { tenantId_email: { tenantId: tenant.id, email: 'worker@posant.demo' } },
    update: { password: await bcrypt.hash('worker123', 10), role: 'WORKER', defaultBranchId: branch.id },
    create: {
      tenantId: tenant.id,
      defaultBranchId: branch.id,
      email: 'worker@posant.demo',
      username: 'mesero',
      password: await bcrypt.hash('worker123', 10),
      role: 'WORKER',
    },
  });

  return { tenant, branch, admin };
}

async function seedSuperAdmin() {
  const email = process.env.SUPERADMIN_EMAIL ?? 'superadmin@posant.demo';
  const username = process.env.SUPERADMIN_USERNAME ?? 'superadmin';
  const password = process.env.SUPERADMIN_PASSWORD ?? 'super123';
  const hash = await bcrypt.hash(password, 10);
  const existing = await prisma.user.findFirst({
    where: { tenantId: null, role: 'SUPERADMIN', OR: [{ email }, { username }] },
  });
  if (existing) {
    await prisma.user.update({
      where: { id: existing.id },
      data: { email, username, password: hash, role: 'SUPERADMIN', isActive: true, defaultBranchId: null },
    });
  } else {
    await prisma.user.create({
      data: { tenantId: null, email, username, password: hash, role: 'SUPERADMIN', defaultBranchId: null },
    });
  }
  return email;
}

async function main() {
  const superEmail = await seedSuperAdmin();

  // Demo tenant 1: restaurant / recipe-first
  const { tenant, branch, admin } = await seedTenant({
    slug: 'hierba-mala',
    name: 'Hierba Mala',
    type: 'RESTAURANT',
    nit: '900.123.456-7',
    adminPassword: 'admin123',
  });

  // Demo tenant 2: fruver / direct-only (same admin email -> proves tenant-scoped uniqueness)
  await seedTenant({
    slug: 'fruver-demo',
    name: 'Fruver La Esquina',
    type: 'FRUVER',
    nit: '900.999.888-1',
    adminPassword: 'fruver123',
  });

  if ((await prisma.product.count({ where: { tenantId: tenant.id } })) > 0) {
    console.log('Datos de demostración ya existen; se omitió la carga duplicada.');
    return;
  }

  const provider = await prisma.provider.create({
    data: {
      tenantId: tenant.id,
      name: 'Distribuidora Andina',
      accountNumber: 'Bancolombia 123456789',
      phone: '310 555 0101',
    },
  });
  await prisma.providerMovement.create({
    data: { tenantId: tenant.id, providerId: provider.id, type: 'INVOICE', amount: 420000, description: 'Factura 00123' },
  });

  const ingredientData = [
    { name: 'Pan brioche', typeUnity: 'und', stock: 40, minStock: 10, price: 1200, origin: 'Panadería local' },
    { name: 'Carne de res', typeUnity: 'und', stock: 30, minStock: 8, price: 5500, origin: 'Frigorífico' },
    { name: 'Queso cheddar', typeUnity: 'und', stock: 35, minStock: 10, price: 1400, origin: 'Lácteos' },
    { name: 'Lechuga', typeUnity: 'und', stock: 25, minStock: 6, price: 800, origin: 'Plaza de mercado' },
    { name: 'Tomate', typeUnity: 'und', stock: 25, minStock: 6, price: 700, origin: 'Plaza de mercado' },
    { name: 'Limón', typeUnity: 'und', stock: 60, minStock: 15, price: 300, origin: 'Plaza de mercado' },
    { name: 'Panela', typeUnity: 'und', stock: 50, minStock: 10, price: 500, origin: 'Distribuidora' },
  ];
  const ingredients = {};
  for (const data of ingredientData) {
    ingredients[data.name] = await prisma.ingredient.create({
      data: { ...data, tenantId: tenant.id, providerId: provider.id },
    });
  }

  const products = [
    {
      name: 'Hamburguesa Clásica', category: 'Hamburguesas', price: 18500, rappiPrice: 19500, barcode: '7701000000011',
      recipe: [
        ['Pan brioche', 2], ['Carne de res', 1], ['Queso cheddar', 1], ['Lechuga', 1], ['Tomate', 1],
      ],
    },
    {
      name: 'Hamburguesa Doble', category: 'Hamburguesas', price: 24500, rappiPrice: 25500, barcode: '7701000000028',
      recipe: [['Pan brioche', 2], ['Carne de res', 2], ['Queso cheddar', 2], ['Lechuga', 1]],
    },
    { name: 'Cerveza Nacional', category: 'Cervezas', price: 6500, stock: 24, minStock: 6, barcode: '7701000000035' },
    { name: 'Limonada de panela', category: 'Bebidas', price: 5000, barcode: '7701000000042', recipe: [['Limón', 2], ['Panela', 1]] },
    { name: 'Papas fritas', category: 'Entradas', price: 9000, stock: 20, minStock: 5, barcode: '7701000000059' },
  ];
  for (const { recipe = [], ...data } of products) {
    await prisma.product.create({
      data: {
        ...data,
        tenantId: tenant.id,
        typeUnity: 'und',
        stock: data.stock ?? 0,
        ingredients: {
          create: recipe.map(([name, quantity]) => ({
            tenantId: tenant.id,
            ingredientId: ingredients[name].id,
            quantity,
          })),
        },
      },
    });
  }

  for (const name of ['Catan', 'Uno', 'Cartas']) {
    await prisma.game.create({ data: { tenantId: tenant.id, name } });
  }

  await prisma.alert.create({
    data: {
      tenantId: tenant.id,
      title: 'Inventario semanal',
      description: 'Revisar existencias de carne y pan antes del fin de semana',
      alertTime: new Date(Date.now() + 86400000),
    },
  });

  await prisma.cashRegisterSession.create({
    data: { tenantId: tenant.id, branchId: branch.id, openedById: admin.id, openingCash: 100000 },
  });

  console.log('Seed listo:');
  console.log(`  SUPERADMIN (sin tenant) = ${superEmail} / ${process.env.SUPERADMIN_PASSWORD ?? 'super123'} | panel /platform`);
  console.log('  tenantSlug = hierba-mala | admin@posant.demo / admin123 | worker@posant.demo / worker123');
  console.log('  tenantSlug = fruver-demo | admin@posant.demo / fruver123 | worker@posant.demo / worker123');
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
