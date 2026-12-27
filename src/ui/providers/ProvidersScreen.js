'use client';

import { useCallback, useEffect, useState } from 'react';
import { X, Plus, Trash2, ChevronRight } from 'lucide-react';
import { getEntity } from '@/config/entities';
import EntityManager from '@/ui/EntityManager';

export default function ProvidersScreen() {
  const [detail, setDetail] = useState(null);
  const [movement, setMovement] = useState({ type: 'INVOICE', amount: '', description: '' });
  const [notice, setNotice] = useState('');

  const loadDetail = useCallback(async (id) => {
    const r = await fetch(`/api/providers/${id}/detail`);
    if (r.ok) setDetail((await r.json()).item);
  }, []);

  const submitMovement = async (e) => {
    e.preventDefault();
    const res = await fetch('/api/providers/movements', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        providerId: detail.id,
        type: movement.type,
        amount: Number(movement.amount),
        description: movement.description || null,
      }),
    });
    const data = await res.json();
    if (!res.ok) { setNotice(data.error?.message ?? 'Error'); return; }
    setMovement({ type: 'INVOICE', amount: '', description: '' });
    loadDetail(detail.id);
  };

  const deleteMovement = async (id) => {
    if (!window.confirm('¿Eliminar movimiento?')) return;
    await fetch(`/api/providers/movements/${id}`, { method: 'DELETE' });
    loadDetail(detail.id);
  };

  return (
    <>
      <EntityManager
        entity={getEntity('providers')}
        permissions={getEntity('providers').permissions}
        extra={
          <p className="text-xs text-muted">Toque un proveedor para ver saldo, insumos y facturas/pagos.</p>
        }
        onRowClick={(row) => loadDetail(row.id)}
      />
      {notice && <p className="text-xs text-danger mt-2">{notice}</p>}

      {detail && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-end md:items-center justify-center p-0 md:p-4">
          <div className="bg-surface border border-line w-full md:max-w-lg max-h-[92dvh] rounded-t-3xl md:rounded-3xl flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-line">
              <div>
                <h2 className="font-extrabold">{detail.name}</h2>
                <p className="text-xs text-muted">{detail.accountNumber} · {detail.phone ?? '—'}</p>
              </div>
              <button type="button" onClick={() => setDetail(null)} className="touch rounded-xl" aria-label="Cerrar"><X size={20} /></button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              <div className="rounded-2xl bg-accent/30 p-4 flex items-center justify-between">
                <span className="text-sm font-bold">Saldo actual</span>
                <span className="text-2xl font-extrabold">${Number(detail.balance).toLocaleString('es-CO')}</span>
              </div>

              <div>
                <h3 className="text-xs font-bold text-muted uppercase mb-2">Insumos asociados</h3>
                <div className="flex flex-wrap gap-1.5">
                  {detail.ingredients.map((i) => (
                    <span key={i.id} className="px-2.5 py-1 rounded-xl bg-surface2 text-xs">{i.name} ({i.stock} {i.typeUnity})</span>
                  ))}
                  {detail.ingredients.length === 0 && <span className="text-xs text-muted">Sin insumos</span>}
                </div>
              </div>

              <form onSubmit={submitMovement} className="rounded-2xl bg-surface2 p-4 space-y-2">
                <div className="text-xs font-bold">Registrar INVOICE / PAYMENT</div>
                <div className="flex gap-2">
                  <select
                    value={movement.type}
                    onChange={(e) => setMovement((m) => ({ ...m, type: e.target.value }))}
                    className="rounded-xl bg-surface border border-line px-3 py-2 text-xs"
                  >
                    <option value="INVOICE">Factura (aumenta saldo)</option>
                    <option value="PAYMENT">Pago (reduce saldo)</option>
                  </select>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={movement.amount}
                    onChange={(e) => setMovement((m) => ({ ...m, amount: e.target.value }))}
                    placeholder="Monto"
                    className="flex-1 rounded-xl bg-surface border border-line px-3 py-2 text-xs"
                    required
                  />
                </div>
                <div className="flex gap-2">
                  <input
                    value={movement.description}
                    onChange={(e) => setMovement((m) => ({ ...m, description: e.target.value }))}
                    placeholder="Descripción / factura"
                    className="flex-1 rounded-xl bg-surface border border-line px-3 py-2 text-xs"
                  />
                  <button type="submit" className="touch px-4 rounded-xl bg-accent text-accentink font-bold flex items-center gap-1 text-xs">
                    <Plus size={14} /> Agregar
                  </button>
                </div>
              </form>

              <div>
                <h3 className="text-xs font-bold text-muted uppercase mb-2">Historial</h3>
                <div className="divide-y divide-line rounded-2xl border border-line overflow-hidden">
                  {detail.movements.map((m) => (
                    <div key={m.id} className="p-3 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-bold">{m.type} · {m.description ?? '—'}</div>
                        <div className="text-muted">{new Date(m.createdAt).toLocaleDateString('es-CO')}</div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className={m.type === 'INVOICE' ? 'text-ink font-bold' : 'text-ok font-bold'}>
                          {m.type === 'INVOICE' ? '+' : '-'}${Number(m.amount).toLocaleString('es-CO')}
                        </span>
                        <button type="button" onClick={() => deleteMovement(m.id)} className="touch rounded-lg text-danger" aria-label="Eliminar">
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                  {detail.movements.length === 0 && <p className="p-4 text-xs text-muted text-center">Sin movimientos</p>}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
