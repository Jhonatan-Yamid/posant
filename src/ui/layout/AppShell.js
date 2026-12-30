'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { signOut } from 'next-auth/react';
import {
  ShoppingBag,
  Boxes,
  LayoutGrid,
  Package,
  Leaf,
  Truck,
  Receipt,
  Tags,
  BarChart3,
  Settings,
  Gamepad2,
  Bell,
  Users,
  Building2,
  LogOut,
  ChevronRight,
  Plus,
  Warehouse,
} from 'lucide-react';
import { NAV_ITEMS, MORE_ITEMS, can } from '@/config/permissions';
import ThemeApplier from '@/ui/layout/ThemeApplier';
import PushOptIn from '@/ui/pwa/PushOptIn';

const ICONS = {
  ShoppingBag, Boxes, LayoutGrid, Package, Leaf, Truck, Receipt,
  Tags, BarChart3, Settings, Gamepad2, Bell, Users, Building2, Plus, Warehouse,
};

export default function AppShell({ user, tenant, children }) {
  const pathname = usePathname();
  const role = user.role;
  const themeMode = tenant?.themeMode ?? user.themeMode ?? 'LIGHT';
  const accent = tenant?.primaryColor ?? user.primaryColor ?? '#FEDB71';

  const moreVisible = [
    ...MORE_ITEMS,
    { href: '/games', label: 'Juegos de mesa', icon: 'Gamepad2', permission: 'games:read' },
    { href: '/alerts', label: 'Alertas', icon: 'Bell', permission: 'settings:read' },
  ].filter((item) => can(role, item.permission));

  const tabs = NAV_ITEMS.filter((item) => can(role, item.permission));

  return (
    <>
      <ThemeApplier themeMode={themeMode} primaryColor={accent} />
      <div className="min-h-dvh flex flex-col md:flex-row">
        <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-surface border-r border-line p-5 gap-6 z-20">
          <Link href="/pos" className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-accent text-accentink flex items-center justify-center font-black text-xl">
              P
            </div>
            <div className="min-w-0">
              <div className="font-extrabold tracking-tight truncate">{tenant?.name ?? 'POSANT'}</div>
              <div className="text-xs text-muted truncate">{role === 'ADMIN' ? 'Administrador' : 'Mesero / Cocina'}</div>
            </div>
          </Link>
          <nav className="flex flex-col gap-1 overflow-y-auto flex-1">
            {[...tabs, ...moreVisible].map((item) => {
              const Icon = ICONS[item.icon] ?? LayoutGrid;
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              if (item.center) {
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-3 px-3 py-3 rounded-2xl text-sm font-bold transition ${
                      active ? 'bg-accent text-accentink' : 'hover:bg-surface2 text-ink'
                    }`}
                  >
                    <span className="w-10 h-10 rounded-full bg-accent text-accentink flex items-center justify-center shrink-0 shadow-sm">
                      <Icon size={22} strokeWidth={2.5} />
                    </span>
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              }
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-3 px-3 py-3 rounded-2xl text-sm font-medium transition ${
                    active ? 'bg-accent text-accentink font-bold' : 'hover:bg-surface2 text-ink'
                  }`}
                >
                  <Icon size={18} />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </nav>
          <div className="border-t border-line pt-4 flex items-center justify-between gap-2">
            <div className="text-xs text-muted truncate">{user.name ?? user.email}</div>
            <button
              type="button"
              onClick={() => signOut({ callbackUrl: '/login' })}
              className="touch rounded-xl px-3 hover:bg-surface2 text-muted flex items-center gap-1"
              title="Cerrar sesión"
            >
              <LogOut size={16} />
            </button>
          </div>
        </aside>

        <div className="flex-1 md:pl-64 flex flex-col min-w-0">
          <header className="sticky top-0 z-10 bg-bg/90 backdrop-blur border-b border-line px-4 md:px-6 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-9 h-9 rounded-2xl bg-accent text-accentink flex md:hidden items-center justify-center font-black">
                P
              </div>
              <div className="min-w-0">
                <div className="font-bold text-sm truncate">{tenant?.name ?? 'POSANT'}</div>
                <div className="text-[11px] text-muted truncate">
                  {user.tenantName} · {role} · Stock: {tenant?.stockZeroPolicy ?? 'BLOCK'}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <PushOptIn />
              <button
                type="button"
                onClick={() => signOut({ callbackUrl: '/login' })}
                className="touch md:hidden rounded-2xl px-3 bg-surface border border-line text-muted"
                title="Salir"
              >
                <LogOut size={18} />
              </button>
            </div>
          </header>

          <main className="flex-1 px-3 md:px-6 pt-4 pb-36 md:pb-8 max-w-5xl w-full mx-auto">
            {children}
          </main>
        </div>

        <nav className="fixed bottom-0 inset-x-0 z-30 md:hidden bg-surface/95 backdrop-blur border-t border-line px-2 pt-1 pb-[max(env(safe-area-inset-bottom),0.5rem)]">
          <div className="grid grid-cols-3 items-end gap-1">
            {tabs.map((item) => {
              const Icon = ICONS[item.icon] ?? LayoutGrid;
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              if (item.center) {
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-label="Nueva venta"
                    className="flex flex-col items-center justify-center -mt-7"
                  >
                    <span className={`w-16 h-16 rounded-full bg-accent text-accentink shadow-lg border-4 border-surface flex items-center justify-center ${
                      active ? 'ring-2 ring-accentink/30' : ''
                    }`}>
                      <Icon size={30} strokeWidth={2.5} />
                    </span>
                    <span className={`text-[11px] font-bold mt-1 ${active ? 'text-ink' : 'text-muted'}`}>{item.label}</span>
                  </Link>
                );
              }
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex flex-col items-center justify-center gap-0.5 py-2 min-h-[56px] rounded-2xl text-[11px] font-semibold ${
                    active ? 'bg-accent text-accentink' : 'text-muted'
                  }`}
                >
                  <Icon size={20} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      </div>
    </>
  );
}
