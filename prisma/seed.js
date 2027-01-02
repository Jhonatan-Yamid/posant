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

  await prisma.category.upsert({
    where: { tenantId_name: { tenantId: tenant.id, name: 'Adiciones' } },
    update: { isAddition: true, isActive: true },
    create: { tenantId: tenant.id, name: 'Adiciones', isAddition: true },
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

async function ensureAdditionProducts(tenantId) {
  const category = await prisma.category.findFirst({
    where: { tenantId, isAddition: true }, orderBy: { id: 'asc' },
  });
  if (!category) return;
  const additions = [
    { name: 'Queso extra', price: 2000, stock: 50, barcode: '7701000000066' },
    { name: 'Carne extra', price: 4500, stock: 30, barcode: '7701000000073' },
    { name: 'Tocino', price: 3000, stock: 30, barcode: '7701000000080' },
  ];
  const invCategory = await prisma.category.findFirst({ where: { tenantId, name: 'Distribuidora', isInventory: true } });
  for (const data of additions) {
    const exists = await prisma.product.findFirst({ where: { tenantId, barcode: data.barcode } });
    if (!exists) {
      await prisma.product.create({
        data: { ...data, tenantId, categoryId: category.id, inventoryCategoryId: invCategory?.id ?? null, typeUnity: 'und', hasDirectStock: true },
      });
    }
  }
}

async function ensureInventoryCategories(tenantId) {
  const names = ['Verduras', 'D1', 'Distribuidora', 'Cervecería'];
  const invCategories = {};
  for (const name of names) {
    invCategories[name] = await prisma.category.upsert({
      where: { tenantId_name: { tenantId, name } },
      update: { isInventory: true, isActive: true },
      create: { tenantId, name, isInventory: true, isActive: true },
    });
  }
  const ingredientAssignments = {
    'Lechuga': 'Verduras', 'Tomate': 'Verduras', 'Limón': 'Verduras',
    'Pan brioche': 'D1', 'Panela': 'D1',
    'Carne de res': 'Distribuidora', 'Queso cheddar': 'Distribuidora',
  };
  for (const [name, category] of Object.entries(ingredientAssignments)) {
    await prisma.ingredient.updateMany({
      where: { tenantId, name, OR: [{ categoryId: null }, { category: { name: 'General (inventario)' } }] },
      data: { categoryId: invCategories[category].id },
    });
  }
  const productAssignments = {
    'Cerveza Nacional': 'Cervecería', 'Papas fritas': 'D1',
    'Queso extra': 'Distribuidora', 'Carne extra': 'Distribuidora', 'Tocino': 'Distribuidora',
  };
  for (const [name, category] of Object.entries(productAssignments)) {
    await prisma.product.updateMany({
      where: { tenantId, name, OR: [{ inventoryCategoryId: null }, { inventoryCategory: { name: 'General (inventario)' } }] },
      data: { inventoryCategoryId: invCategories[category].id },
    });
  }
  // Los compuestos no tienen stock propio (SPEC-0010): limpiar backfill previo.
  const composed = await prisma.product.findMany({
    where: { tenantId, ingredients: { some: {} } },
    select: { id: true },
  });
  if (composed.length) {
    await prisma.product.updateMany({
      where: { id: { in: composed.map((p) => p.id) } },
      data: { inventoryCategoryId: null },
    });
  }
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
    await ensureAdditionProducts(tenant.id);
    await ensureInventoryCategories(tenant.id);
    console.log('Datos de demostración ya existen; se aseguraron las categorías, inventario y adiciones.');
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

  const categoryDefs = [
    ['Hamburguesas', false],
    ['Cervezas', false],
    ['Bebidas', false],
    ['Entradas', false],
    ['Adiciones', true],
    ['Verduras', false],
    ['D1', false],
    ['Distribuidora', false],
    ['Cervecería', false],
  ];
  const categories = {};
  for (const [name, isAddition] of categoryDefs) {
    const c = await prisma.category.upsert({
      where: { tenantId_name: { tenantId: tenant.id, name } },
      update: { isAddition, isInventory: ['Verduras', 'D1', 'Distribuidora', 'Cervecería'].includes(name) },
      create: { tenantId: tenant.id, name, isAddition, isInventory: ['Verduras', 'D1', 'Distribuidora', 'Cervecería'].includes(name) },
    });
    categories[name] = c.id;
  }

  const ingredientData = [
    { name: 'Pan brioche', typeUnity: 'und', stock: 40, minStock: 10, price: 1200, category: 'D1' },
    { name: 'Carne de res', typeUnity: 'und', stock: 30, minStock: 8, price: 5500, category: 'Distribuidora' },
    { name: 'Queso cheddar', typeUnity: 'und', stock: 35, minStock: 10, price: 1400, category: 'Distribuidora' },
    { name: 'Lechuga', typeUnity: 'und', stock: 25, minStock: 6, price: 800, category: 'Verduras' },
    { name: 'Tomate', typeUnity: 'und', stock: 25, minStock: 6, price: 700, category: 'Verduras' },
    { name: 'Limón', typeUnity: 'und', stock: 60, minStock: 15, price: 300, category: 'Verduras' },
    { name: 'Panela', typeUnity: 'und', stock: 50, minStock: 10, price: 500, category: 'D1' },
  ];
  const ingredients = {};
  for (const { category, ...data } of ingredientData) {
    ingredients[data.name] = await prisma.ingredient.create({
      data: { ...data, categoryId: categories[category], origin: provider.name, tenantId: tenant.id, providerId: provider.id },
    });
  }

  const products = [
    {
      name: 'Hamburguesa Clásica', categoryId: categories['Hamburguesas'], price: 18500, barcode: '7701000000011',
      recipe: [
        ['Pan brioche', 2], ['Carne de res', 1], ['Queso cheddar', 1], ['Lechuga', 1], ['Tomate', 1],
      ],
    },
    {
      name: 'Hamburguesa Doble', categoryId: categories['Hamburguesas'], price: 24500, barcode: '7701000000028',
      recipe: [['Pan brioche', 2], ['Carne de res', 2], ['Queso cheddar', 2], ['Lechuga', 1]],
    },
    { name: 'Cerveza Nacional', categoryId: categories['Cervezas'], inventoryCategoryId: categories['Cervecería'], price: 6500, stock: 24, minStock: 6, barcode: '7701000000035', hasDirectStock: true },
    { name: 'Limonada de panela', categoryId: categories['Bebidas'], price: 5000, barcode: '7701000000042', recipe: [['Limón', 2], ['Panela', 1]] },
    { name: 'Papas fritas', categoryId: categories['Entradas'], inventoryCategoryId: categories['D1'], price: 9000, stock: 20, minStock: 5, barcode: '7701000000059', hasDirectStock: true },
    { name: 'Queso extra', categoryId: categories['Adiciones'], inventoryCategoryId: categories['Distribuidora'], price: 2000, stock: 50, barcode: '7701000000066', hasDirectStock: true },
    { name: 'Carne extra', categoryId: categories['Adiciones'], inventoryCategoryId: categories['Distribuidora'], price: 4500, stock: 30, barcode: '7701000000073', hasDirectStock: true },
    { name: 'Tocino', categoryId: categories['Adiciones'], inventoryCategoryId: categories['Distribuidora'], price: 3000, stock: 30, barcode: '7701000000080', hasDirectStock: true },
  ];
  for (const { recipe = [], ...data } of products) {
    await prisma.product.create({
      data: {
        ...data,
        tenantId: tenant.id,
        typeUnity: 'und',
        rappiPrice: Math.round((data.price * (1 + Number(tenant.rappiMarginPercent ?? 35) / 100) + Number.EPSILON) * 100) / 100,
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

  await prisma.game.createMany({
    data: ['Catan', 'Uno', 'Cartas'].map((name) => ({ tenantId: tenant.id, name })),
    skipDuplicates: true,
  });

  await prisma.alert.create({
    data: {
      tenantId: tenant.id,
      title: 'Inventario semanal',
      description: 'Revisar existencias de carne y pan antes del fin de semana',
      alertTime: new Date(Date.now() + 86400000),
    },
  });

  console.log('Seed listo:');
  console.log(`  SUPERADMIN (sin tenant) = ${superEmail} / ${process.env.SUPERADMIN_PASSWORD ?? 'super123'} | panel /platform`);
  console.log('  tenantSlug = hierba-mala | admin@posant.demo / admin123 | worker@posant.demo / worker123');
  console.log('  tenantSlug = fruver-demo | admin@posant.demo / fruver123 | worker@posant.demo / worker123');
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
