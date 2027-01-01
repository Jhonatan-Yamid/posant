// Declarative RBAC matrix.
// Tenant plane: ADMIN / WORKER. Platform plane: SUPERADMIN (no tenant).
// Keys: `${resource}:${action}` -> allowed roles.
export const PERMISSIONS = {
  'inventory:read': ['ADMIN', 'WORKER'],
  'inventory:adjust': ['ADMIN', 'WORKER'],
  'inventory:movements': ['ADMIN', 'WORKER'],

  'sales:read': ['ADMIN', 'WORKER'],
  'sales:create': ['ADMIN', 'WORKER'],
  'sales:update': ['ADMIN', 'WORKER'],
  'sales:pay': ['ADMIN', 'WORKER'],
  'sales:print': ['ADMIN', 'WORKER'],
  'sales:share': ['ADMIN', 'WORKER'],
  'sales:totals': ['ADMIN'],
  'sales:discount': ['ADMIN'],
  'sales:delete': ['ADMIN'],
  'sales:void': ['ADMIN'],

  'categories:read': ['ADMIN'],
  'categories:create': ['ADMIN'],
  'categories:update': ['ADMIN'],
  'categories:delete': ['ADMIN'],

  'products:read': ['ADMIN'],
  'products:create': ['ADMIN'],
  'products:update': ['ADMIN'],
  'products:delete': ['ADMIN'],

  'ingredients:read': ['ADMIN'],
  'ingredients:create': ['ADMIN'],
  'ingredients:update': ['ADMIN'],
  'ingredients:delete': ['ADMIN'],

  'providers:read': ['ADMIN'],
  'providers:create': ['ADMIN'],
  'providers:update': ['ADMIN'],
  'providers:delete': ['ADMIN'],
  'providers:movements': ['ADMIN'],

  'games:read': ['ADMIN', 'WORKER'],
  'games:create': ['ADMIN'],
  'games:update': ['ADMIN'],
  'games:delete': ['ADMIN'],

  'pricing:read': ['ADMIN'],
  'pricing:create': ['ADMIN'],
  'pricing:update': ['ADMIN'],
  'pricing:publish': ['ADMIN'],

  'cash:open': ['ADMIN', 'WORKER'],

  'reports:read': ['ADMIN'],
  'settings:read': ['ADMIN', 'WORKER'],
  'settings:update': ['ADMIN'],

  'users:read': ['ADMIN'],
  'users:create': ['ADMIN'],
  'users:update': ['ADMIN'],
  'users:delete': ['ADMIN'],

  'branches:read': ['ADMIN'],
  'branches:create': ['ADMIN'],
  'branches:update': ['ADMIN'],

  'staff:read': ['ADMIN', 'WORKER'],
  'staff:pay': ['ADMIN'],

  'platform:manage': ['SUPERADMIN'],
};

export function can(role, permission) {
  const allowed = PERMISSIONS[permission];
  if (!allowed) return false;
  return allowed.includes(role);
}

export const NAV_ITEMS = [
  { href: '/sales', label: 'Ventas del día', icon: 'Receipt', permission: 'sales:read', tab: true },
  { href: '/pos', label: 'Ventas', icon: 'Plus', permission: 'sales:create', tab: true, center: true },
  { href: '/more', label: 'Más', icon: 'LayoutGrid', permission: 'settings:read', tab: true },
];

export const MORE_ITEMS = [
  { href: '/inventory', label: 'Inventario', icon: 'Boxes', permission: 'inventory:read' },
  { href: '/categories', label: 'Categorías', icon: 'Tags', permission: 'categories:read' },
  { href: '/inventory-categories', label: 'Categorías de inventario', icon: 'Warehouse', permission: 'categories:read' },
  { href: '/products', label: 'Productos', icon: 'Package', permission: 'products:read' },
  { href: '/ingredients', label: 'Ingredientes', icon: 'Leaf', permission: 'ingredients:read' },
  { href: '/providers', label: 'Proveedores', icon: 'Truck', permission: 'providers:read' },
  { href: '/pricing', label: 'Borrador de precios', icon: 'Tags', permission: 'pricing:read' },
  { href: '/reports', label: 'Reportes', icon: 'BarChart3', permission: 'reports:read' },
  { href: '/users', label: 'Usuarios', icon: 'Users', permission: 'users:read' },
  { href: '/branches', label: 'Sucursales', icon: 'Building2', permission: 'branches:read' },
  { href: '/settings', label: 'Configuración', icon: 'Settings', permission: 'settings:read' },
  { href: '/staff-debts', label: 'Consumo personal / Nómina', icon: 'Users', permission: 'staff:read' },
];
