'use client';

import { useCallback, useEffect, useState } from 'react';
import { Bell, Plus, Send, Pencil, Trash2, X } from 'lucide-react';
import { can } from '@/config/permissions';
import { getEntity } from '@/config/entities';
import { formatDateTimeLocalInAppZone } from '@/lib/business-day';
import { useApp } from '@/ui/layout/AppProvider';
import GenericFormModal from '@/ui/form-modal/GenericFormModal';

const entity = getEntity('alerts');
const fmt = (v) => (v ? new Date(v).toLocaleString('es-CO') : '—');

export default function AlertsScreen() {
  const { role } = useApp();
  const canEdit = can(role, 'settings:update');
  const [items, setItems] = useState([]);
  const [q, setQ] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [sendingId, setSendingId] = useState(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const params = new URLSearchParams({ limit: '100' });
    if (q) params.set('q', q);
    const res = await fetch(`/api/alerts?${params}`);
    if (!res.ok) return;
    const data = await res.json();
    setItems(data.items ?? []);
  }, [q]);

  useEffect(() => {
    Promise.resolve().then(() => { load(); });
  }, [load]);

  const submit = async (payload, initial) => {
    setSaving(true);
    setError('');
    try {
      const res = await fetch(initial ? `/api/alerts/${initial.id}` : '/api/alerts', {
        method: initial ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message ?? 'No se pudo guardar');
      setModalOpen(false);
      setEditing(null);
      setNotice('Alerta guardada');
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const sendNow = async (row) => {
    setSendingId(row.id);
    setError('');
    setNotice('');
    try {
      const res = await fetch(`/api/alerts/${row.id}/send`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message ?? 'No se pudo enviar');
      setNotice(`Alerta enviada a ${data.sent} dispositivo(s)${data.failed ? ` · ${data.failed} fallido(s)` : ''}`);
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setSendingId(null);
    }
  };

  const remove = async (row) => {
    if (!window.confirm(`¿Eliminar la alerta "${row.title}"?`)) return;
    const res = await fetch(`/api/alerts/${row.id}`, { method: 'DELETE' });
    if (!res.ok) {
      const data = await res.json();
      setError(data.error?.message ?? 'No se pudo eliminar');
      return;
    }
    await load();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-extrabold tracking-tight flex items-center gap-2">
          <Bell size={22} /> Alertas
        </h1>
        {canEdit && (
          <button
            type="button"
            onClick={() => { setEditing(null); setError(''); setModalOpen(true); }}
            className="touch px-4 rounded-2xl bg-accent text-accentink text-xs font-extrabold flex items-center gap-1.5"
          >
            <Plus size={16} /> Nueva alerta
          </button>
        )}
      </div>

      <p className="text-xs text-muted">
        Las alertas se envían como notificaciones push a los dispositivos que instalaron la app y activaron las alertas.
        Use «Activar alertas» arriba a la derecha en este dispositivo.
      </p>

      {notice && <div className="rounded-2xl bg-accent/30 border border-line px-4 py-2 text-xs font-medium">{notice}</div>}
      {error && <div className="rounded-2xl bg-danger/10 text-danger px-4 py-2 text-xs font-medium">{error}</div>}

      <div className="pill flex items-center gap-2 px-4">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar alerta..."
          className="bg-transparent outline-none py-3 w-full text-sm"
        />
      </div>

      <div className="card divide-y divide-line overflow-hidden">
        {items.length === 0 && <p className="p-6 text-sm text-muted text-center">Sin alertas creadas</p>}
        {items.map((a) => (
          <div key={a.id} className="p-4 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className={`text-sm font-extrabold truncate ${a.isActive === false ? 'text-muted line-through' : ''}`}>{a.title}</span>
                {a.repeatWeekly && <span className="pill px-2 py-0.5 text-[10px] font-bold">Semanal</span>}
                {a.isActive === false && <span className="pill px-2 py-0.5 text-[10px] font-bold">Inactiva</span>}
              </div>
              <p className="text-xs text-muted mt-1 whitespace-pre-wrap">{a.description}</p>
              <p className="text-[11px] text-muted mt-1">
                Programada: {fmt(a.alertTime)} · Último envío: {fmt(a.lastSentAt)}
              </p>
            </div>
            {canEdit && (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => sendNow(a)}
                  disabled={sendingId === a.id}
                  aria-label={`Enviar ahora: ${a.title}`}
                  className="touch px-3 rounded-2xl bg-accent text-accentink text-xs font-extrabold flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Send size={14} /> {sendingId === a.id ? 'Enviando...' : 'Enviar ahora'}
                </button>
                <button
                  type="button"
                  onClick={() => { setEditing({ ...a, alertTime: formatDateTimeLocalInAppZone(a.alertTime) }); setError(''); setModalOpen(true); }}
                  aria-label={`Editar: ${a.title}`}
                  className="touch rounded-2xl p-2.5 bg-surface border border-line"
                >
                  <Pencil size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => remove(a)}
                  aria-label={`Eliminar: ${a.title}`}
                  className="touch rounded-2xl p-2.5 bg-surface border border-line text-danger"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      {modalOpen && (
        <GenericFormModal
          open={modalOpen}
          entity={entity}
          initial={editing}
          saving={saving}
          onSubmit={submit}
          onClose={() => setModalOpen(false)}
        />
      )}
      {error && modalOpen && (
        <div className="fixed bottom-4 inset-x-4 z-[60] rounded-2xl bg-danger text-white px-4 py-2 text-xs flex justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} aria-label="Cerrar" className="rounded-lg flex items-center justify-center shrink-0 hover:bg-surface2"><X size={14} /></button>
        </div>
      )}
    </div>
  );
}
