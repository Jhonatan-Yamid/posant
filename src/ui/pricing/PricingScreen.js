'use client';

import { useCallback, useEffect, useState } from 'react';
import { Plus, Check, X, Send, Ban, Tags } from 'lucide-react';

const money = (n) => `$${Number(n ?? 0).toLocaleString('es-CO')}`;

export default function PricingScreen() {
  const [batches, setBatches] = useState([]);
  const [products, setProducts] = useState([]);
  const [selectedBatchId, setSelectedBatchId] = useState(null);
  const [newBatch, setNewBatch] = useState({ name: '', notes: '' });
  const [addItem, setAddItem] = useState({ productId: '', draftPrice: '', draftRappiPrice: '' });
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const [b, p] = await Promise.all([
      fetch('/api/price-drafts').then((r) => r.json()),
      fetch('/api/products?limit=500').then((r) => r.json()),
    ]);
    setBatches(b.items ?? []);
    setProducts(p.items ?? []);
    setSelectedBatchId((cur) => cur ?? b.items?.[0]?.id ?? null);
  }, []);

  useEffect(() => {
    Promise.resolve().then(() => { load(); });
  }, [load]);

  const batch = batches.find((b) => b.id === selectedBatchId) ?? null;

  const call = async (url, method, body) => {
    setSaving(true);
    setNotice('');
    try {
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message ?? 'Error en la operación');
      await load();
      return data;
    } catch (e) {
      setNotice(e.message);
      return null;
    } finally {
      setSaving(false);
    }
  };

  const createBatch = async (e) => {
    e.preventDefault();
    const res = await call('/api/price-drafts', 'POST', { name: newBatch.name, notes: newBatch.notes || null, items: [] });
    if (res?.item) {
      setSelectedBatchId(res.item.id);
      setNewBatch({ name: '', notes: '' });
      setNotice('Lote creado');
    }
  };

  const addDraft = async (e) => {
    e.preventDefault();
    if (!batch) return;
    const res = await call(`/api/price-drafts/${batch.id}/items`, 'POST', {
      items: [
        {
          productId: Number(addItem.productId),
          draftPrice: Number(addItem.draftPrice),
          draftRappiPrice: addItem.draftRappiPrice === '' ? null : Number(addItem.draftRappiPrice),
        },
      ],
    });
    if (res) setAddItem({ productId: '', draftPrice: '', draftRappiPrice: '' });
  };

  const patchDraft = (draftId, payload) => call(`/api/price-drafts/items/${draftId}`, 'PATCH', payload);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold tracking-tight flex items-center gap-2"><Tags size={20} /> Borrador de precios</h1>
      </div>
      {notice && <div className="rounded-2xl bg-accent/30 border border-line px-4 py-2 text-xs font-medium">{notice}</div>}

      <form onSubmit={createBatch} className="card p-4 space-y-3">
        <h2 className="font-bold text-sm">Nuevo lote de precios</h2>
        <div className="flex flex-wrap gap-2">
          <input
            value={newBatch.name}
            onChange={(e) => setNewBatch((n) => ({ ...n, name: e.target.value }))}
            placeholder="Nombre del lote (ej. Aumento enero)"
            required
            className="flex-1 min-w-[200px] rounded-2xl bg-surface2 border border-line px-4 py-3 text-sm"
          />
          <button type="submit" disabled={saving} className="touch px-5 rounded-2xl bg-accent text-accentink font-bold flex items-center gap-1.5">
            <Plus size={16} /> Crear lote
          </button>
        </div>
      </form>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {batches.map((b) => (
          <button
            key={b.id}
            type="button"
            onClick={() => setSelectedBatchId(b.id)}
            className={`touch shrink-0 px-4 rounded-2xl text-xs font-bold border ${
              b.id === selectedBatchId ? 'bg-accent text-accentink border-accent' : 'bg-surface border-line'
            }`}
          >
            #{b.id} {b.name} · {b.status}
          </button>
        ))}
      </div>

      {batch && (
        <div className="space-y-3">
          <div className="card p-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-extrabold">{batch.name}</div>
              <div className="text-xs text-muted">Estado: {batch.status} · {batch.items.length} productos · {batch.notes ?? ''}</div>
            </div>
            {batch.status === 'DRAFT' && (
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => call(`/api/price-drafts/${batch.id}/cancel`, 'POST')}
                  className="touch px-3 rounded-2xl bg-surface2 border border-line text-xs font-bold text-muted flex items-center gap-1"
                >
                  <Ban size={14} /> Cancelar
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={async () => {
                    const res = await call(`/api/price-drafts/${batch.id}/publish`, 'POST');
                    if (res) setNotice(`Lote publicado · ${res.item.items.length} cambios registrados en historial`);
                  }}
                  className="touch px-4 rounded-2xl bg-accent text-accentink text-xs font-extrabold flex items-center gap-1"
                >
                  <Send size={14} /> Publicar seleccionados
                </button>
              </div>
            )}
          </div>

          {batch.status === 'DRAFT' && (
            <form onSubmit={addDraft} className="card p-4 space-y-2">
              <div className="text-xs font-bold text-muted">Agregar producto al lote</div>
              <div className="flex flex-wrap gap-2">
                <select
                  value={addItem.productId}
                  onChange={(e) => {
                    const p = products.find((x) => x.id === Number(e.target.value));
                    setAddItem((a) => ({
                      ...a,
                      productId: e.target.value,
                      draftPrice: p ? String(p.price) : '',
                    }));
                  }}
                  required
                  className="flex-1 min-w-[180px] rounded-2xl bg-surface2 border border-line px-3 py-3 text-sm"
                >
                  <option value="">— Producto —</option>
                  {products.map((p) => <option key={p.id} value={p.id}>{p.name} (actual {money(p.price)})</option>)}
                </select>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={addItem.draftPrice}
                  onChange={(e) => setAddItem((a) => ({ ...a, draftPrice: e.target.value }))}
                  placeholder="Nuevo precio"
                  required
                  className="w-32 rounded-2xl bg-surface2 border border-line px-3 py-3 text-sm"
                />
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={addItem.draftRappiPrice}
                  onChange={(e) => setAddItem((a) => ({ ...a, draftRappiPrice: e.target.value }))}
                  placeholder="Rappi (opc.)"
                  className="w-32 rounded-2xl bg-surface2 border border-line px-3 py-3 text-sm"
                />
                <button type="submit" disabled={saving} className="touch px-4 rounded-2xl bg-surface2 border border-line font-bold text-sm">
                  Agregar
                </button>
              </div>
            </form>
          )}

          <div className="grid gap-2">
            {batch.items.map((d) => (
              <div key={d.id} className="card p-4 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={batch.status !== 'DRAFT' || saving}
                  onClick={() => patchDraft(d.id, { isSelected: !d.isSelected })}
                  className={`touch w-11 h-11 rounded-2xl flex items-center justify-center border ${
                    d.isSelected ? 'bg-accent text-accentink border-accent' : 'bg-surface2 border-line text-muted'
                  }`}
                  aria-label="Seleccionar para publicar"
                >
                  <Check size={18} />
                </button>
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-sm truncate">{d.product?.name}</div>
                  <div className="text-[11px] text-muted">
                    Actual {money(d.currentPrice)} → <b className="text-ink">{money(d.draftPrice)}</b>
                    {d.draftRappiPrice != null ? ` · Rappi ${money(d.draftRappiPrice)}` : ''}
                  </div>
                </div>
                {batch.status === 'DRAFT' && (
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      defaultValue={d.draftPrice}
                      onBlur={(e) => {
                        const v = Number(e.target.value);
                        if (v !== Number(d.draftPrice)) patchDraft(d.id, { draftPrice: v });
                      }}
                      className="w-28 rounded-xl bg-surface2 border border-line px-3 py-2 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => patchDraft(d.id, { draftPrice: d.currentPrice, draftRappiPrice: null })}
                      className="touch rounded-xl text-muted hover:bg-surface2"
                      title="Revertir a precio actual"
                    >
                      <X size={15} />
                    </button>
                  </div>
                )}
              </div>
            ))}
            {batch.items.length === 0 && (
              <div className="card p-6 text-center text-sm text-muted">Agregue productos al lote para preparar cambios de precio.</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
