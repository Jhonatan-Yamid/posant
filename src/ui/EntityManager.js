'use client';

import { useCallback, useEffect, useState } from 'react';
import GenericDataTable from '@/ui/data-table/GenericDataTable';
import GenericFormModal from '@/ui/form-modal/GenericFormModal';

export default function EntityManager({ entity, permissions, optionSets = {}, extraPanel, extra, onRowClick }) {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit] = useState(25);
  const [q, setQ] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [extraOptions, setExtraOptions] = useState({});

  const load = useCallback(async () => {
    const params = new URLSearchParams({ page: String(page), limit: String(limit) });
    if (q) params.set('q', q);
    const res = await fetch(`${entity.apiPath}?${params}`);
    if (!res.ok) return;
    const data = await res.json();
    setItems(data.items ?? []);
    setTotal(data.total ?? 0);
  }, [entity.apiPath, page, limit, q]);

  useEffect(() => {
    Promise.resolve().then(() => { load(); });
  }, [load]);

  useEffect(() => {
    if (extraPanel?.enabled) {
      fetch('/api/ingredients?limit=200')
        .then((r) => r.json())
        .then((d) =>
          setExtraOptions((prev) => ({
            ...prev,
            ingredientOptions: (d.items ?? []).map((i) => ({ value: i.id, label: `${i.name} (${i.stock} ${i.typeUnity})` })),
          }))
        )
        .catch(() => {});
    }
    if (optionSets.providerId === 'dynamic') {
      fetch('/api/providers?limit=200')
        .then((r) => r.json())
        .then((d) =>
          setExtraOptions((prev) => ({
            ...prev,
            providerId: (d.items ?? []).map((p) => ({ value: p.id, label: p.name })),
          }))
        )
        .catch(() => {});
    }
    if (optionSets.defaultBranchId === 'dynamic') {
      fetch('/api/branches?limit=200')
        .then((r) => r.json())
        .then((d) =>
          setExtraOptions((prev) => ({
            ...prev,
            defaultBranchId: (d.items ?? []).map((b) => ({ value: b.id, label: b.name })),
          }))
        )
        .catch(() => {});
    }
  }, [extraPanel?.enabled, optionSets.providerId, optionSets.defaultBranchId]);

  const handleSubmit = async (payload, initial) => {
    setSaving(true);
    try {
      const url = initial ? `${entity.apiPath}/${initial.id}` : entity.apiPath;
      const res = await fetch(url, {
        method: initial ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message ?? 'Error al guardar');
      setModalOpen(false);
      setEditing(null);
      setNotice('Guardado correctamente');
      load();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (row) => {
    if (!window.confirm(`¿Eliminar ${entity.singular} "${row.name ?? row.id}"?`)) return;
    const res = await fetch(`${entity.apiPath}/${row.id}`, { method: 'DELETE' });
    if (!res.ok) {
      const data = await res.json();
      setNotice(data.error?.message ?? 'No se pudo eliminar');
      return;
    }
    load();
  };

  const mergedOptions = { ...entity.fieldOptions, ...optionSets, ...extraOptions };

  return (
    <>
      {notice && (
        <div className="mb-3 rounded-2xl bg-accent/30 border border-line px-4 py-2 text-xs font-medium flex justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} className="font-bold">✕</button>
        </div>
      )}
      <GenericDataTable
        entity={entity}
        extra={extra}
        onRowClick={onRowClick}
        items={items}
        total={total}
        page={page}
        limit={limit}
        q={q}
        onSearch={(v) => { setQ(v); setPage(1); }}
        onPage={setPage}
        canCreate={permissions.create}
        canEdit={permissions.update}
        canDelete={permissions.delete}
        onCreate={() => { setEditing(null); setModalOpen(true); }}
        onEdit={(row) => { setEditing(row); setModalOpen(true); }}
        onDelete={handleDelete}
      />
      {modalOpen && <GenericFormModal
        open={modalOpen}
        entity={entity}
        initial={editing}
        options={mergedOptions}
        extraPanel={extraPanel}
        saving={saving}
        onSubmit={handleSubmit}
        onClose={() => setModalOpen(false)}
      />}
    </>
  );
}
