'use client';

import Link from 'next/link';
import { getEntity } from '@/config/entities';
import { can } from '@/config/permissions';
import { useApp } from '@/ui/layout/AppProvider';
import EntityManager from '@/ui/EntityManager';

export default function EntityPage({ entityKey, optionSets = {}, extraPanel, extra, onRowClick }) {
  const { role } = useApp();
  const entity = getEntity(entityKey);
  if (!can(role, entity.permissions.read)) {
    return (
      <div className="card p-8 text-center space-y-3">
        <h1 className="text-xl font-extrabold">Acceso restringido</h1>
        <p className="text-sm text-muted">Su perfil no tiene permisos para {entity.title.toLowerCase()}.</p>
        <Link href="/pos" className="inline-block touch px-5 rounded-2xl bg-accent text-accentink font-bold">
          Volver a Ventas
        </Link>
      </div>
    );
  }
  return (
    <EntityManager
      entity={entity}
      permissions={entity.permissions}
      optionSets={optionSets}
      extraPanel={extraPanel}
      extra={extra}
      onRowClick={onRowClick}
    />
  );
}
