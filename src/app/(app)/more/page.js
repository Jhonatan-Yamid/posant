'use client';

import Link from 'next/link';
import { ChevronRight, LogOut } from 'lucide-react';
import { signOut } from 'next-auth/react';
import { MORE_ITEMS, can } from '@/config/permissions';
import { useApp } from '@/ui/layout/AppProvider';

const EXTRA = [
  { href: '/games', label: 'Juegos de mesa', icon: 'Gamepad2', permission: 'games:read' },
  { href: '/alerts', label: 'Alertas', icon: 'Bell', permission: 'settings:read' },
];

export default function MorePage() {
  const { role, tenant, user } = useApp();
  const items = [...MORE_ITEMS, ...EXTRA].filter((i) => can(role, i.permission));
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold tracking-tight">Más</h1>
      <div className="card divide-y divide-line overflow-hidden">
        {items.map((item) => (
          <Link key={item.href} href={item.href} className="touch flex items-center justify-between px-4 py-3.5 hover:bg-surface2">
            <span className="font-semibold text-sm">{item.label}</span>
            <ChevronRight size={18} className="text-muted" />
          </Link>
        ))}
      </div>
      <div className="card p-4 text-xs text-muted space-y-1">
        <div className="font-bold text-ink">{tenant?.name}</div>
        <div>Perfil: {role} · Usuario: {user?.username}</div>
        <div>Política de stock: {tenant?.stockZeroPolicy}</div>
        <div>Tema: {tenant?.themeMode}</div>
      </div>
      <button
        type="button"
        onClick={() => signOut({ callbackUrl: '/login' })}
        className="touch w-full rounded-2xl bg-surface border border-line font-semibold flex items-center justify-center gap-2 text-danger"
      >
        <LogOut size={17} /> Cerrar sesión
      </button>
    </div>
  );
}
