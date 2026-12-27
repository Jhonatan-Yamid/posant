import { z } from 'zod';
import { productSchema, ingredientSchema } from '@/config/schemas';

const moneyField = (name, label, required = true) => ({
  name,
  label,
  type: 'number',
  required,
  step: '0.01',
});

const commonProductFields = [
  { name: 'name', label: 'Nombre', type: 'text', required: true },
  { name: 'category', label: 'Categoría', type: 'text', required: true, default: 'Desconocida' },
  { name: 'barcode', label: 'Código de barras', type: 'text' },
  moneyField('price', 'Precio normal'),
  moneyField('rappiPrice', 'Precio Rappi', false),
  moneyField('stock', 'Stock', false),
  moneyField('minStock', 'Stock mínimo', false),
  { name: 'typeUnity', label: 'Unidad', type: 'text', default: 'und' },
  { name: 'description', label: 'Descripción', type: 'textarea' },
  { name: 'isActive', label: 'Activo', type: 'boolean', default: true },
];

export const ENTITIES = {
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
    searchFields: ['name', 'barcode', 'category'],
    include: { ingredients: { include: { ingredient: true } } },
    schema: productSchema,
    columns: [
      { key: 'name', label: 'Nombre', primary: true },
      { key: 'category', label: 'Categoría', badge: true },
      { key: 'price', label: 'Precio', type: 'currency' },
      { key: 'rappiPrice', label: 'Rappi', type: 'currency' },
      { key: 'stock', label: 'Stock', type: 'number' },
      { key: 'barcode', label: 'Código' },
    ],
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
    searchFields: ['name', 'origin'],
    include: { provider: true },
    schema: ingredientSchema,
    columns: [
      { key: 'name', label: 'Nombre', primary: true },
      { key: 'typeUnity', label: 'Unidad', badge: true },
      { key: 'price', label: 'Costo', type: 'currency' },
      { key: 'stock', label: 'Stock', type: 'number' },
      { key: 'minStock', label: 'Mínimo', type: 'number' },
    ],
    fields: [
      { name: 'name', label: 'Nombre', type: 'text', required: true },
      { name: 'typeUnity', label: 'Unidad', type: 'text', required: true, default: 'und' },
      moneyField('price', 'Costo'),
      moneyField('stock', 'Stock', false),
      moneyField('minStock', 'Stock mínimo', false),
      { name: 'origin', label: 'Origen', type: 'text', default: 'Desconocido' },
      { name: 'providerId', label: 'Proveedor ID', type: 'number' },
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
      alertTime: z.string().datetime().or(z.string()),
      repeatDay: z.number().int().min(0).max(7).nullable().optional(),
      repeatWeekly: z.boolean().default(false),
    }),
    columns: [
      { key: 'title', label: 'Título', primary: true },
      { key: 'description', label: 'Descripción' },
      { key: 'alertTime', label: 'Fecha', type: 'date' },
    ],
    fields: [
      { name: 'title', label: 'Título', type: 'text', required: true },
      { name: 'description', label: 'Descripción', type: 'textarea', required: true },
      { name: 'alertTime', label: 'Fecha y hora', type: 'datetime-local', required: true },
      { name: 'repeatWeekly', label: 'Repetir semanalmente', type: 'boolean' },
    ],
  },
};

export function getEntity(key) {
  const entity = ENTITIES[key];
  if (!entity) throw new Error(`Entidad no configurada: ${key}`);
  return entity;
}
