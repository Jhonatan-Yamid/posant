'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Check, X, Send, Ban, Tags, Search } from 'lucide-react';
import { useApp } from '@/ui/layout/AppProvider';
import { calculateRappiPrice } from '@/core/sales/pricing';
import { groupItemsByCategory } from '@/core/catalog/group-by-category';

const money = (n) => `$${Number(n ?? 0).toLocaleString('es-CO')}`;
const PAGE_SIZE = 200;

const formatDate = (raw) => raw
  ? new Date(raw).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })
  : '';

const statusClass = (status) => status === 'DRAFT'
  ? 'bg-accent/40 text-accentink border-accent'
  : status === 'PUBLISHED'
    ? 'bg-surface2 text-ok border-line'
    : 'bg-surface2 text-muted border-line';

async function loadAllProducts() {
  const first = await fetch(`/api/products?limit=${PAGE_SIZE}&page=1&isActive=true`).then((r) => r.json());
  const pages = Math.ceil(Number(first.total ?? first.items?.length ?? 0) / PAGE_SIZE);
  if (pages <= 1) return first.items ?? [];
  const rest = await Promise.all(
    Array.from({ length: pages - 1 }, (_, i) =>
      fetch(`/api/products?limit=${PAGE_SIZE}&page=${i + 2}&isActive=true`)
        .then((r) => r.json())
        .then((d) => d.items ?? [])
    )
  );
  return [...(first.items ?? []), ...rest.flat()];
}

export default function PricingScreen() {
  const { tenant } = useApp();
  const rappiPercent = Number(tenant?.rappiMarginPercent ?? 35);

  const [batches, setBatches] = useState([]);
  const [products, setProducts] = useState([]);
  const [selectedBatchId, setSelectedBatchId] = useState(null);
  const [newBatch, setNewBatch] = useState({ name: '', notes: '' });
  const [priceEdits, setPriceEdits] = useState({});
  const [catalogQ, setCatalogQ] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const [b, p] = await Promise.all([
      fetch('/api/price-drafts').then((r) => r.json()),
      loadAllProducts(),
    ]);
    const sorted = [...(b.items ?? [])].sort(
      (x, y) => new Date(y.createdAt) - new Date(x.createdAt) || y.id - x.id
    );
    setBatches(sorted);
    setProducts(p);
  }, []);

  useEffect(() => {
    Promise.resolve().then(() => { load(); });
  }, [load]);

  const modalBatch = batches.find((b) => b.id === selectedBatchId) ?? null;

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
      setPriceEdits({});
      setNotice(`Lote #${res.item.id} creado`);
    }
  };

  const publish = async (batch) => {
    const selectedCount = (batch.items ?? []).filter((i) => i.isSelected).length;
    if (!confirm(`¿Publicar ${selectedCount} producto${selectedCount === 1 ? '' : 's'} seleccionados del lote #${batch.id} (${batch.name})?`)) return;
    const res = await call(`/api/price-drafts/${batch.id}/publish`, 'POST');
    if (res) {
      setNotice(`Lote #${batch.id} publicado · ${res.item.items.length} cambios registrados en historial`);
    }
  };

  const cancel = async (batch) => {
    if (!confirm(`¿Cancelar el lote #${batch.id} (${batch.name})?`)) return;
    const res = await call(`/api/price-drafts/${batch.id}/cancel`, 'POST');
    if (res) {
      setSelectedBatchId(null);
      setPriceEdits({});
      setNotice(`Lote #${batch.id} cancelado`);
    }
  };

  const patchDraft = (draftId, payload) => call(`/api/price-drafts/items/${draftId}`, 'PATCH', payload);

  const pendingEdits = useMemo(() => {
    const byId = new Map(products.map((p) => [String(p.id), p]));
    return Object.entries(priceEdits).filter(([id, raw]) => {
      const p = byId.get(String(id));
      return p && raw !== '' && Number.isFinite(Number(raw)) && Number(raw) >= 0
        && Math.abs(Number(raw) - Number(p.price)) > 0.001;
    });
  }, [priceEdits, products]);

  const groups = useMemo(() => {
    const term = catalogQ.trim().toLowerCase();
    const list = term ? products.filter((p) => String(p.name).toLowerCase().includes(term)) : products;
    return groupItemsByCategory(list);
  }, [products, catalogQ]);

  const addAllToBatch = async () => {
    if (!modalBatch || pendingEdits.length === 0) return;
    const items = pendingEdits.map(([id, raw]) => ({ productId: Number(id), draftPrice: Number(raw) }));
    const res = await call(`/api/price-drafts/${modalBatch.id}/items`, 'POST', { items });
    if (res) {
      setPriceEdits({});
      setNotice(`${items.length} producto${items.length === 1 ? '' : 's'} agregado${items.length === 1 ? '' : 's'} al lote #${modalBatch.id}`);
    }
  };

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

      <div className="card divide-y divide-line overflow-hidden">
        {batches.map((b) => (
          <div key={b.id} className="p-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => { setSelectedBatchId(b.id); setPriceEdits({}); setCatalogQ(''); }}
              className="touch flex-1 min-w-0 flex flex-wrap items-center gap-x-2 gap-y-1 text-left rounded-2xl px-2"
            >
              <span className="text-xs font-extrabold text-muted">#{b.id}</span>
              <span className="font-extrabold text-sm truncate">{b.name}</span>
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-xl border ${statusClass(b.status)}`}>{b.status}</span>
              <span className="text-[11px] text-muted">{formatDate(b.createdAt)} · {b.items.length} productos</span>
            </button>
            {b.status === 'DRAFT' && (
              <button
                type="button"
                disabled={saving}
                onClick={() => publish(b)}
                className="touch px-4 rounded-2xl bg-accent text-accentink text-xs font-extrabold flex items-center gap-1.5 shrink-0"
              >
                <Send size={14} /> Publicar
              </button>
            )}
          </div>
        ))}
        {batches.length === 0 && (
          <div className="p-6 text-center text-sm text-muted">Sin lotes todavía. Cree uno arriba para preparar cambios de precio.</div>
        )}
      </div>

      {modalBatch && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end md:items-center justify-center p-0 md:p-4">
          <div className="bg-surface border border-line w-full md:max-w-5xl max-h-[92dvh] rounded-t-3xl md:rounded-3xl flex flex-col overflow-hidden">
            <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-line">
              <div className="min-w-0">
                <div className="font-extrabold text-lg flex items-center gap-2 flex-wrap">
                  <span>#{modalBatch.id}</span>
                  <span>{modalBatch.name}</span>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-xl border ${statusClass(modalBatch.status)}`}>
                    {modalBatch.status}
                  </span>
                </div>
                <div className="text-xs text-muted mt-0.5">
                  {formatDate(modalBatch.createdAt)} · {modalBatch.items.length} productos
                  {modalBatch.notes ? ` · ${modalBatch.notes}` : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => { setSelectedBatchId(null); setPriceEdits({}); }}
                className="touch rounded-xl flex items-center justify-center shrink-0 hover:bg-surface2"
                aria-label="Cerrar"
              >
                <X size={20} />
              </button>
            </div>

            <div className="p-4 md:p-5 space-y-5 overflow-y-auto flex-1">
              {modalBatch.status === 'DRAFT' && (
                <section className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-extrabold text-sm">Editar precios del catálogo</h3>
                      <p className="text-[11px] text-muted">Todos los productos por categoría del menú. Los cambios en rojo aún no están agregados al lote.</p>
                    </div>
                    <div className="pill flex items-center gap-2 px-3 py-1.5 w-full sm:w-60">
                      <Search size={15} className="text-muted" />
                      <input
                        value={catalogQ}
                        onChange={(e) => setCatalogQ(e.target.value)}
                        placeholder="Buscar producto..."
                        aria-label="Buscar producto en catálogo"
                        className="bg-transparent outline-none py-1 w-full text-xs"
                      />
                    </div>
                  </div>

                  {pendingEdits.length > 0 && (
                    <div className="card p-3 flex items-center gap-3 sticky top-2 z-20">
                      <div className="text-xs font-bold flex-1">
                        <span className="text-danger">{pendingEdits.length} pendiente{pendingEdits.length === 1 ? '' : 's'}</span>
                        <span className="text-muted"> · sin agregar al lote</span>
                      </div>
                      <button
                        type="button"
                        onClick={addAllToBatch}
                        disabled={saving}
                        className="touch px-4 rounded-2xl bg-accent text-accentink text-xs font-extrabold flex items-center gap-1.5"
                      >
                        <Plus size={15} /> Agregar todo al lote
                      </button>
                    </div>
                  )}

                  <div className="space-y-2">
                    {groups.map((g) => {
                      const groupPending = g.items.filter((p) => pendingEdits.some(([id]) => String(id) === String(p.id))).length;
                      return (
                        <div key={g.name} className="card overflow-hidden">
                          <div className="flex items-center gap-2 px-3 py-3">
                            <span className="font-extrabold text-sm flex-1">{g.name}</span>
                            {groupPending > 0 && <span className="text-[11px] font-bold text-danger">{groupPending} pend.</span>}
                            <span className="text-[11px] text-muted">{g.items.length} ítems</span>
                          </div>
                          <div className="px-3 pb-3 pt-1 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                            {g.items.map((p) => {
                              const raw = priceEdits[p.id] ?? '';
                              const changed = pendingEdits.some(([id]) => String(id) === String(p.id));
                              return (
                                <div key={p.id} className={`rounded-xl border p-2 ${changed ? 'border-danger/60 bg-danger/5' : 'border-line bg-surface/40'}`}>
                                  <div className={`text-xs font-bold leading-tight truncate ${changed ? 'text-danger' : ''}`}>{p.name}</div>
                                  <div className="text-[10px] text-muted font-semibold mt-0.5">
                                    Actual {money(p.price)} · Rappi {money(calculateRappiPrice(p.price, rappiPercent))}
                                  </div>
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    value={raw}
                                    onChange={(e) => setPriceEdits((m) => ({ ...m, [p.id]: e.target.value }))}
                                    placeholder={money(p.price)}
                                    aria-label={`Nuevo precio de ${p.name}`}
                                    className={`w-full rounded-xl bg-surface border px-1 py-2 text-center text-sm font-extrabold outline-none mt-1 ${changed ? 'border-danger text-danger' : 'border-line'}`}
                                  />
                                  {changed && (
                                    <div className="text-[10px] text-danger font-bold mt-0.5 text-right">
                                      → {money(Number(raw))} · Rappi {money(calculateRappiPrice(Number(raw), rappiPercent))}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                    {groups.length === 0 && (
                      <div className="card p-6 text-center text-sm text-muted">No hay productos para este filtro.</div>
                    )}
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={addAllToBatch}
                      disabled={saving || pendingEdits.length === 0}
                      className="touch px-4 rounded-2xl bg-accent text-accentink text-xs font-extrabold flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <Plus size={15} /> Agregar todo al lote ({pendingEdits.length})
                    </button>
                  </div>
                </section>
              )}

              <section className="space-y-2">
                <h3 className="font-extrabold text-sm">Productos en este lote</h3>
                {modalBatch.items.map((d) => (
                  <div key={d.id} className="card p-4 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={modalBatch.status !== 'DRAFT' || saving}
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
                        {' · Rappi '}{money(calculateRappiPrice(d.draftPrice, rappiPercent))}
                      </div>
                    </div>
                    {modalBatch.status === 'DRAFT' && (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          inputMode="decimal"
                          key={`${d.id}:${d.draftPrice}`}
                          defaultValue={d.draftPrice}
                          onBlur={(e) => {
                            const v = Number(e.target.value);
                            if (Number.isFinite(v) && v >= 0 && v !== Number(d.draftPrice)) patchDraft(d.id, { draftPrice: v });
                          }}
                          className="w-28 rounded-xl bg-surface2 border border-line px-3 py-2 text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => patchDraft(d.id, { draftPrice: d.currentPrice })}
                          className="touch rounded-xl text-muted hover:bg-surface2"
                          title="Revertir a precio actual"
                        >
                          <X size={15} />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
                {modalBatch.items.length === 0 && (
                  <div className="card p-6 text-center text-sm text-muted">Agregue productos al lote desde el editor de arriba.</div>
                )}
              </section>
            </div>

            {modalBatch.status === 'DRAFT' && (
              <div className="p-4 border-t border-line flex gap-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => cancel(modalBatch)}
                  className="touch flex-1 rounded-2xl bg-surface2 border border-line text-xs font-bold text-muted flex items-center justify-center gap-1.5"
                >
                  <Ban size={14} /> Cancelar lote
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => publish(modalBatch)}
                  className="touch flex-1 rounded-2xl bg-accent text-accentink text-xs font-extrabold flex items-center justify-center gap-1.5"
                >
                  <Send size={14} /> Publicar seleccionados
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
