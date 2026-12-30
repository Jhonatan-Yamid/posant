import { z } from 'zod';
import { productSchema, categorySchema, ingredientSchema, userSchema, branchSchema } from '@/config/schemas';
import { UNIT_FIELD_OPTIONS } from '@/config/units';
import { parseAlertTime } from '@/lib/business-day';

const moneyField = (name, label, required = true) => ({
  name,
  label,
  type: 'number',
  required,
  step: '0.01',
});

const commonProductFields = [
  { name: 'name', label: 'Nombre', type: 'text', required: true },
  { name: 'categoryId', label: 'Categoría (menú)', type: 'select', required: true },
  { name: 'inventoryCategoryId', label: 'Categoría de inventario', type: 'searchSelect' },
  { name: 'barcode', label: 'Código de barras', type: 'text' },
  moneyField('price', 'Precio normal'),
  moneyField('rappiPrice', 'Precio Rappi', false),
  moneyField('stock', 'Stock', false),
  moneyField('minStock', 'Stock mínimo', false),
  { name: 'typeUnity', label: 'Unidad de inventario', type: 'select', default: 'und' },
  { name: 'description', label: 'Descripción', type: 'textarea' },
  { name: 'isActive', label: 'Activo', type: 'boolean', default: true },
];

export const ENTITIES = {
  categories: {
    resource: 'categories',
    model: 'Category',
    title: 'Categorías',
    singular: 'Categoría',
    apiPath: '/api/categories',
    permissions: {
      read: 'categories:read',
      create: 'categories:create',
      update: 'categories:update',
      delete: 'categories:delete',
    },
    searchFields: ['name'],
    defaultOrder: { name: 'asc' },
    fixedWhere: { isInventory: false },
    schema: categorySchema,
    columns: [
      { key: 'name', label: 'Categoría', primary: true, badge: true },
      { key: 'isAddition', label: '¿Adición?' },
      { key: 'isInventory', label: '¿Inventario?' },
      { key: 'isActive', label: 'Activa' },
    ],
    fields: [
      { name: 'name', label: 'Nombre', type: 'text', required: true },
      { name: 'isAddition', label: 'Es categoría de adiciones', type: 'boolean', default: false },
      { name: 'isInventory', label: 'Es categoría de inventario', type: 'boolean', default: false },
      { name: 'isActive', label: 'Activa', type: 'boolean', default: true },
    ],
  },
  inventoryCategories: {
    resource: 'inventoryCategories',
    model: 'Category',
    title: 'Categorías de inventario',
    singular: 'Categoría de inventario',
    apiPath: '/api/inventory-categories',
    permissions: {
      read: 'categories:read',
      create: 'categories:create',
      update: 'categories:update',
      delete: 'categories:delete',
    },
    searchFields: ['name'],
    defaultOrder: { name: 'asc' },
    fixedWhere: { isInventory: true },
    defaultData: { isInventory: true },
    schema: categorySchema,
    columns: [
      { key: 'name', label: 'Categoría', primary: true, badge: true },
      { key: 'isActive', label: 'Activa' },
    ],
    fields: [
      { name: 'name', label: 'Nombre', type: 'text', required: true },
      { name: 'isActive', label: 'Activa', type: 'boolean', default: true },
    ],
  },
  products: {
    resource: 'products',
    model: 'Product',
    title: 'Productos',
    singular: 'Producto',
    apiPath: '/api/products',
    permissions: {
      read: 'products:read',
      create: 'products:create',
      update: 'products:update',
      delete: 'products:delete',
    },
    searchFields: ['name', 'barcode', 'category.name'],
    defaultOrder: { name: 'asc' },
    groupBy: { key: 'category', emptyLabel: 'Sin categoría' },
    include: { category: true, ingredients: { include: { ingredient: true } } },
    schema: productSchema,
    serialize: (p) => ({ ...p, category: p.category?.name ?? 'Desconocida' }),
    columns: [
      { key: 'name', label: 'Nombre', primary: true },
      { key: 'category', label: 'Categoría', badge: true },
      { key: 'price', label: 'Precio', type: 'currency' },
      { key: 'rappiPrice', label: 'Rappi', type: 'currency' },
      { key: 'stock', label: 'Stock', type: 'number' },
      { key: 'barcode', label: 'Código' },
    ],
    fieldOptions: { typeUnity: UNIT_FIELD_OPTIONS },
    fields: commonProductFields,
  },
  ingredients: {
    resource: 'ingredients',
    model: 'Ingredient',
    title: 'Ingredientes',
    singular: 'Ingrediente',
    apiPath: '/api/ingredients',
    permissions: {
      read: 'ingredients:read',
      create: 'ingredients:create',
      update: 'ingredients:update',
      delete: 'ingredients:delete',
    },
    searchFields: ['name', 'origin', 'provider.name', 'category.name'],
    defaultOrder: { name: 'asc' },
    groupBy: { key: 'category', emptyLabel: 'Sin categoría' },
    include: { provider: true, category: true },
    fieldEndpoints: { categoryId: '/api/inventory-categories' },
    fieldOptions: { typeUnity: UNIT_FIELD_OPTIONS },
    schema: ingredientSchema,
    serialize: (i) => ({
      ...i,
      origin: i.provider?.name ?? i.origin ?? 'Desconocido',
      providerName: i.provider?.name ?? '—',
      category: i.category?.name ?? 'Sin categoría',
    }),
    columns: [
      { key: 'name', label: 'Nombre', primary: true },
      { key: 'category', label: 'Categoría', badge: true },
      { key: 'providerName', label: 'Origen (proveedor)' },
      { key: 'typeUnity', label: 'Unidad', badge: true },
      { key: 'price', label: 'Costo', type: 'currency' },
      { key: 'stock', label: 'Stock', type: 'number' },
      { key: 'minStock', label: 'Mínimo', type: 'number' },
    ],
    fields: [
      { name: 'name', label: 'Nombre', type: 'text', required: true },
      { name: 'categoryId', label: 'Categoría de inventario', type: 'searchSelect', required: true },
      { name: 'typeUnity', label: 'Unidad de inventario', type: 'select', required: true, default: 'und' },
      moneyField('price', 'Costo'),
      moneyField('stock', 'Stock', false),
      moneyField('minStock', 'Stock mínimo', false),
      { name: 'providerId', label: 'Origen (proveedor)', type: 'searchSelect', required: true },
      { name: 'description', label: 'Descripción', type: 'textarea' },
    ],
  },
  providers: {
    resource: 'providers',
    model: 'Provider',
    title: 'Proveedores',
    singular: 'Proveedor',
    apiPath: '/api/providers',
    permissions: {
      read: 'providers:read',
      create: 'providers:create',
      update: 'providers:update',
      delete: 'providers:delete',
    },
    searchFields: ['name', 'accountNumber', 'phone'],
    schema: z.object({
      name: z.string().min(1).max(160),
      description: z.string().max(1000).nullable().optional(),
      accountNumber: z.string().max(80).default(''),
      phone: z.string().max(40).nullable().optional(),
    }),
    columns: [
      { key: 'name', label: 'Nombre', primary: true },
      { key: 'accountNumber', label: 'Cuenta' },
      { key: 'phone', label: 'Teléfono' },
      { key: 'balance', label: 'Saldo', type: 'currency' },
    ],
    copyAction: { field: 'accountNumber', digitsOnly: true },
    fields: [
      { name: 'name', label: 'Nombre', type: 'text', required: true },
      { name: 'accountNumber', label: 'Número de cuenta / banco', type: 'text' },
      { name: 'phone', label: 'Teléfono', type: 'text' },
      { name: 'description', label: 'Descripción', type: 'textarea' },
    ],
  },
  games: {
    resource: 'games',
    model: 'Game',
    title: 'Juegos de mesa',
    singular: 'Juego',
    apiPath: '/api/games',
    permissions: {
      read: 'games:read',
      create: 'games:create',
      update: 'games:update',
      delete: 'games:delete',
    },
    searchFields: ['name'],
    defaultOrder: { name: 'asc' },
    schema: z.object({ name: z.string().min(1).max(100) }),
    columns: [{ key: 'name', label: 'Nombre', primary: true }],
    fields: [{ name: 'name', label: 'Nombre', type: 'text', required: true }],
  },
  alerts: {
    resource: 'alerts',
    model: 'Alert',
    title: 'Alertas',
    singular: 'Alerta',
    apiPath: '/api/alerts',
    permissions: {
      read: 'settings:read',
      create: 'settings:update',
      update: 'settings:update',
      delete: 'settings:update',
    },
    searchFields: ['title', 'description'],
    schema: z.object({
      title: z.string().min(1).max(160),
      description: z.string().min(1).max(1000),
      alertTime: z.string().transform((v, ctx) => {
        try {
          return parseAlertTime(v);
        } catch {
          ctx.addIssue({ code: 'custom', message: 'Fecha y hora inválida' });
          return z.NEVER;
        }
      }),
      repeatDay: z.number().int().min(0).max(7).nullable().optional(),
      repeatWeekly: z.boolean().default(false),
      isActive: z.boolean().default(true),
    }),
    defaultOrder: { alertTime: 'asc' },
    columns: [
      { key: 'title', label: 'Título', primary: true },
      { key: 'description', label: 'Descripción' },
      { key: 'alertTime', label: 'Fecha', type: 'date' },
    ],
    fields: [
      { name: 'title', label: 'Título', type: 'text', required: true },
      { name: 'description', label: 'Descripción', type: 'textarea', required: true },
      { name: 'alertTime', label: 'Fecha y hora (hora del negocio)', type: 'datetime-local', required: true },
      { name: 'repeatWeekly', label: 'Repetir semanalmente (misma hora)', type: 'boolean' },
      { name: 'isActive', label: 'Activa', type: 'boolean', default: true },
    ],
  },
  users: {
    resource: 'users',
    model: 'User',
    title: 'Usuarios',
    singular: 'Usuario',
    apiPath: '/api/users',
    permissions: {
      read: 'users:read',
      create: 'users:create',
      update: 'users:update',
    },
    searchFields: ['username', 'email'],
    include: { defaultBranch: { select: { id: true, name: true } } },
    fieldOptions: {
      role: [
        { value: 'ADMIN', label: 'Administrador' },
        { value: 'WORKER', label: 'Mesero / Cocina' },
      ],
    },
    schema: userSchema,
    columns: [
      { key: 'username', label: 'Usuario', primary: true },
      { key: 'email', label: 'Correo' },
      { key: 'role', label: 'Rol', badge: true },
      { key: 'defaultBranch', label: 'Sucursal' },
      { key: 'isActive', label: 'Activo' },
    ],
    fields: [
      { name: 'username', label: 'Usuario', type: 'text', required: true },
      { name: 'email', label: 'Correo', type: 'email', required: true },
      { name: 'password', label: 'Contraseña', type: 'password', required: true },
      { name: 'role', label: 'Rol', type: 'select', required: true, default: 'WORKER' },
      { name: 'defaultBranchId', label: 'Sucursal por defecto', type: 'select' },
      { name: 'isActive', label: 'Activo', type: 'boolean', default: true },
    ],
  },
  branches: {
    resource: 'branches',
    model: 'Branch',
    title: 'Sucursales',
    singular: 'Sucursal',
    apiPath: '/api/branches',
    permissions: {
      read: 'branches:read',
      create: 'branches:create',
      update: 'branches:update',
    },
    searchFields: ['name', 'address', 'phone'],
    schema: branchSchema,
    columns: [
      { key: 'name', label: 'Sucursal', primary: true },
      { key: 'address', label: 'Dirección' },
      { key: 'phone', label: 'Teléfono' },
      { key: 'isActive', label: 'Activa' },
    ],
    fields: [
      { name: 'name', label: 'Nombre', type: 'text', required: true },
      { name: 'address', label: 'Dirección', type: 'text' },
      { name: 'phone', label: 'Teléfono', type: 'text' },
      { name: 'printerApi', label: 'API de impresora térmica', type: 'text' },
      { name: 'isActive', label: 'Activa', type: 'boolean', default: true },
    ],
  },
};

export function getEntity(key) {
  const entity = ENTITIES[key];
  if (!entity) throw new Error(`Entidad no configurada: ${key}`);
  return entity;
}
