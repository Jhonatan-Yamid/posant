'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, History, X, AlertTriangle, ChevronDown, ChevronRight, Save, ArrowUp, ArrowDown, RotateCcw } from 'lucide-react';
import { useApp } from '@/ui/layout/AppProvider';
import { parseStockQuantity } from '@/core/inventory/stock-input';
import { formatRelativeAge } from '@/lib/relative-age';

const rowKey = (r) => `${r.targetType}:${r.id}`;

export default function InventoryScreen() {
  const { tenant } = useApp();
  const [tab, setTab] = useState('stock');
  const [categories, setCategories] = useState([]);
  const [q, setQ] = useState('');
  const [lowOnly, setLowOnly] = useState(false);
  const [openCategory, setOpenCategory] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [movements, setMovements] = useState([]);
  const [movQ, setMovQ] = useState('');
  const [movType, setMovType] = useState('');
  const [movFrom, setMovFrom] = useState('');
  const [movTo, setMovTo] = useState('');
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [reorderMode, setReorderMode] = useState(false);
  const [orderDirty, setOrderDirty] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const [hasCustomOrder, setHasCustomOrder] = useState(false);

  const loadMovements = useCallback(async () => {
    const params = new URLSearchParams({ limit: '60' });
    if (movQ.trim()) params.set('q', movQ.trim());
    if (movType) params.set('type', movType);
    if (movFrom) params.set('from', movFrom);
    if (movTo) params.set('to', movTo);
    const mov = await fetch(`/api/inventory/movements?${params}`).then((r) => r.json());
    setMovements(mov.items ?? []);
  }, [movQ, movType, movFrom, movTo]);

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (lowOnly) params.set('lowOnly', 'true');
    const inv = await fetch(`/api/inventory?${params}`).then((r) => r.json());
    const groups = Array.isArray(inv.categories) ? inv.categories : [];
    setCategories(groups);
    setHasCustomOrder(Boolean(inv.hasCustomOrder));
    setOpenCategory((current) =>
      current !== null && groups.some((g) => String(g.id ?? 'uncategorized') === String(current))
        ? current
        : groups[0] != null
          ? String(groups[0].id ?? 'uncategorized')
          : null
    );
  }, [q, lowOnly]);

  useEffect(() => { Promise.resolve().then(() => { load(); }); }, [load]);
  useEffect(() => { Promise.resolve().then(() => { loadMovements(); }); }, [loadMovements]);

  const rows = useMemo(() => categories.flatMap((c) => c.items), [categories]);
  const byKey = useMemo(() => new Map(rows.map((r) => [rowKey(r), r])), [rows]);

  const pending = useMemo(() => {
    const result = [];
    for (const [key, raw] of Object.entries(drafts)) {
      const row = byKey.get(key);
      if (!row) continue;
      const parsed = parseStockQuantity(raw);
      if (!parsed.ok) result.push({ key, row, raw, invalid: true });
      else if (parsed.value !== Number(row.stock)) result.push({ key, row, raw, invalid: false, value: parsed.value });
    }
    return result;
  }, [drafts, byKey]);
  const pendingKeys = useMemo(() => new Set(pending.map((p) => p.key)), [pending]);

  const setDraft = (key, raw) => { setError(''); setDrafts((prev) => ({ ...prev, [key]: raw })); };

  const moveCategory = (index, dir) => {
    setCategories((prev) => {
      const next = [...prev];
      const j = index + dir;
      if (j < 0 || j >= next.length) return prev;
      [next[index], next[j]] = [next[j], next[index]];
      return next;
    });
    setOrderDirty(true);
  };

  const moveItem = (catIndex, itemIndex, dir) => {
    setCategories((prev) => {
      const next = prev.map((c) => ({ ...c, items: [...c.items] }));
      const items = next[catIndex].items;
      const j = itemIndex + dir;
      if (j < 0 || j >= items.length) return prev;
      [items[itemIndex], items[j]] = [items[j], items[itemIndex]];
      return next;
    });
    setOrderDirty(true);
  };

  const saveOrder = async () => {
    setSavingOrder(true); setError(''); setNotice('');
    try {
      const orders = [];
      categories.forEach((cat, ci) => {
        orders.push({ targetType: 'CATEGORY', targetId: Number(cat.id ?? 0), position: ci });
        cat.items.forEach((item, ii) => {
          orders.push({ targetType: item.targetType, targetId: Number(item.id), position: ii });
        });
      });
      const res = await fetch('/api/inventory/order', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ orders }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message ?? 'No se pudo guardar el orden');
      setOrderDirty(false); setHasCustomOrder(true);
      setNotice('Orden guardado para tu usuario');
    } catch (e) { setError(e.message); } finally { setSavingOrder(false); }
  };

  const resetOrder = async () => {
    if (!confirm('¿Restablecer el orden alfabético por defecto?')) return;
    setSavingOrder(true); setError(''); setNotice('');
    try {
      const res = await fetch('/api/inventory/order', { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message ?? 'No se pudo restablecer');
      setOrderDirty(false); setReorderMode(false);
      setNotice('Orden restablecido alfabéticamente');
      await load();
    } catch (e) { setError(e.message); } finally { setSavingOrder(false); }
  };

  const saveAll = async () => {
    if (pending.length === 0 || pending.some((p) => p.invalid)) {
      setError('Revise las cantidades: solo se permiten enteros, decimales o 0');
      return;
    }
    setSaving(true); setError(''); setNotice('');
    try {
      const items = pending.map((p) => ({ targetType: p.row.targetType, targetId: p.row.id, stock: p.raw }));
      const res = await fetch('/api/inventory/bulk-adjust', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items, reason: 'Conteo de inventario' }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message ?? 'No se pudo guardar');
      setDrafts({});
      setNotice(data.updatedCount ? `${data.updatedCount} existencias actualizadas y registradas en el kardex` : 'Sin cambios que guardar');
      await Promise.all([load(), loadMovements()]);
    } catch (e) { setError(e.message); } finally { setSaving(false); }
  };

  const openDetail = async (m) => {
    setDetailLoading(true); setDetail(null);
    try {
      const res = await fetch(`/api/inventory/movements/${m.id}/detail`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message ?? 'No se pudo cargar el detalle');
      setDetail(data);
    } catch (e) { setError(e.message); } finally { setDetailLoading(false); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-extrabold tracking-tight">Inventarios</h1>
        <span className="pill px-3 py-2 text-xs font-bold flex items-center gap-1.5">
          <AlertTriangle size={14} /> Política stock 0: {tenant?.stockZeroPolicy ?? 'BLOCK'}
        </span>
      </div>

      {notice && <div className="rounded-2xl bg-accent/30 border border-line px-4 py-2 text-xs font-medium">{notice}</div>}
      {error && <div className="rounded-2xl bg-danger/10 text-danger px-4 py-2 text-xs font-medium">{error}</div>}

      <div className="flex gap-2 flex-wrap">
        <button type="button" onClick={() => setTab('stock')} className={`touch px-5 rounded-2xl text-sm font-bold ${tab === 'stock' ? 'bg-accent text-accentink' : 'bg-surface border border-line'}`}>Existencias</button>
        <button type="button" onClick={() => setTab('kardex')} className={`touch px-5 rounded-2xl text-sm font-bold flex items-center gap-2 ${tab === 'kardex' ? 'bg-accent text-accentink' : 'bg-surface border border-line'}`}><History size={16} /> Kardex</button>
      </div>

      {tab === 'stock' ? (
        <>
          <div className="flex flex-wrap gap-2">
            <div className="pill flex items-center gap-2 px-4 flex-1 min-w-[200px]">
              <Search size={17} className="text-muted" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar existencia..." className="bg-transparent outline-none py-3 w-full text-sm" />
            </div>
            <button type="button" onClick={() => setLowOnly((v) => !v)} className={`touch px-4 rounded-2xl text-xs font-bold border ${lowOnly ? 'bg-accent text-accentink border-accent' : 'bg-surface border-line'}`}>Solo mínimos</button>
            <button type="button" onClick={() => { setReorderMode((v) => !v); setOrderDirty(false); }} className={`touch px-4 rounded-2xl text-xs font-bold border ${reorderMode ? 'bg-accent text-accentink border-accent' : 'bg-surface border-line'}`}>{reorderMode ? 'Listo' : 'Ordenar'}</button>
          </div>

          {reorderMode && (
            <div className="card p-3 flex flex-wrap items-center gap-2 sticky top-2 z-20">
              <div className="text-xs font-bold flex-1 text-muted">Orden personal: usa ▲ ▼ en categorías e ítems. {hasCustomOrder ? 'Tienes un orden guardado.' : 'Usando orden alfabético.'}</div>
              <button type="button" onClick={resetOrder} disabled={savingOrder} className="touch px-3 rounded-2xl border border-line bg-surface text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"><RotateCcw size={14} /> Restablecer</button>
              <button type="button" onClick={saveOrder} disabled={savingOrder || !orderDirty} className="touch px-4 rounded-2xl bg-accent text-accentink text-xs font-extrabold flex items-center gap-1.5 disabled:opacity-50"><Save size={14} /> {savingOrder ? 'Guardando...' : 'Guardar orden'}</button>
            </div>
          )}

          {pending.length > 0 && !reorderMode && (
            <div className="card p-3 flex items-center gap-3 sticky top-2 z-20">
              <div className="text-xs font-bold flex-1"><span className="text-danger">{pending.length} pendiente{pending.length === 1 ? '' : 's'}</span><span className="text-muted"> · sin guardar</span></div>
              <button type="button" onClick={saveAll} disabled={saving || pending.some((p) => p.invalid)} className="touch px-4 rounded-2xl bg-accent text-accentink text-xs font-extrabold flex items-center gap-1.5 disabled:opacity-50"><Save size={15} /> {saving ? 'Guardando...' : 'Guardar cambios'}</button>
            </div>
          )}

          <div className="space-y-2">
            {categories.length === 0 && <p className="p-6 text-sm text-muted text-center card">Sin existencias para este filtro</p>}
            {categories.map((group, gi) => {
              const key = String(group.id ?? 'uncategorized');
              const isOpen = openCategory === key || reorderMode;
              const groupPending = group.items.filter((r) => pendingKeys.has(rowKey(r))).length;
              return (
                <div key={key} className="card overflow-hidden">
                  <div className="flex items-center gap-1 px-2">
                    {reorderMode && (
                      <div className="flex flex-col shrink-0 py-1">
                        <button type="button" aria-label={`Subir categoría ${group.name}`} disabled={gi === 0} onClick={() => moveCategory(gi, -1)} className="touch w-9 h-8 rounded-lg border border-line bg-surface disabled:opacity-30 flex items-center justify-center"><ArrowUp size={14} /></button>
                        <button type="button" aria-label={`Bajar categoría ${group.name}`} disabled={gi === categories.length - 1} onClick={() => moveCategory(gi, 1)} className="touch w-9 h-8 rounded-lg border border-line bg-surface disabled:opacity-30 flex items-center justify-center mt-1"><ArrowDown size={14} /></button>
                      </div>
                    )}
                    <button type="button" onClick={() => !reorderMode && setOpenCategory(isOpen && !reorderMode ? null : key)} className="flex-1 touch px-2 py-3 flex items-center gap-2 text-left">
                      {!reorderMode && (isOpen ? <ChevronDown size={17} className="text-muted" /> : <ChevronRight size={17} className="text-muted" />)}
                      <span className="font-extrabold text-sm flex-1">{group.name}</span>
                      {groupPending > 0 && <span className="text-[11px] font-bold text-danger">{groupPending} pend.</span>}
                      <span className="text-[11px] text-muted">{group.items.length} ítems</span>
                    </button>
                  </div>
                  {isOpen && (
                    <div className="px-3 pb-3 pt-1 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {group.items.map((r, ii) => {
                        const k = rowKey(r);
                        const isPending = pendingKeys.has(k);
                        const raw = drafts[k] ?? String(r.stock);
                        return (
                          <div key={k} className={`rounded-xl border p-2 ${isPending ? 'border-danger/40 bg-danger/5' : 'border-line bg-surface/40'}`}>
                            <div className="flex items-start gap-2">
                              {reorderMode && (
                                <div className="flex flex-col shrink-0">
                                  <button type="button" aria-label={`Subir ${r.name}`} disabled={ii === 0} onClick={() => moveItem(gi, ii, -1)} className="touch w-8 h-8 rounded-lg border border-line bg-surface disabled:opacity-30 flex items-center justify-center"><ArrowUp size={13} /></button>
                                  <button type="button" aria-label={`Bajar ${r.name}`} disabled={ii === group.items.length - 1} onClick={() => moveItem(gi, ii, 1)} className="touch w-8 h-8 rounded-lg border border-line bg-surface disabled:opacity-30 flex items-center justify-center mt-1"><ArrowDown size={13} /></button>
                                </div>
                              )}
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="flex items-baseline justify-between gap-2">
                                  <span className={`text-xs font-bold leading-tight truncate ${isPending ? 'text-danger' : ''}`}>{r.name}</span>
                                  <span className="text-[10px] text-muted shrink-0 text-right">{formatRelativeAge(r.lastUpdatedAt)}</span>
                                </div>
                                <div className="text-[10px] text-muted font-semibold leading-tight">{r.unit}</div>
                                <input type="text" inputMode="decimal" value={raw} onChange={(e) => setDraft(k, e.target.value)} aria-label={`Cantidad de ${r.name}`} disabled={reorderMode} className={`w-full rounded-xl bg-surface border px-1 py-2 text-center text-sm font-extrabold outline-none ${isPending ? 'border-danger text-danger' : 'border-line'} disabled:opacity-60`} />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      ) : (
        <>
          <div className="card p-3 space-y-2">
            <div className="flex flex-wrap gap-2">
              <div className="pill flex items-center gap-2 px-3 flex-1 min-w-[180px]">
                <Search size={16} className="text-muted" />
                <input value={movQ} onChange={(e) => setMovQ(e.target.value)} placeholder="Producto, ingrediente, usuario..." aria-label="Buscar en kardex" className="bg-transparent outline-none py-2 w-full text-xs" />
              </div>
              <select value={movType} onChange={(e) => setMovType(e.target.value)} aria-label="Tipo de movimiento" className="pill px-3 py-2 text-xs font-bold bg-surface outline-none">
                <option value="">Todos los tipos</option>
                <option value="BULK_ADJUST">Actualización masiva</option>
                <option value="ADJUSTMENT">ADJUSTMENT</option>
                <option value="SALE_DEDUCTION">SALE_DEDUCTION</option>
                <option value="SALE_REVERSAL">SALE_REVERSAL</option>
                <option value="PURCHASE_IN">PURCHASE_IN</option>
                <option value="WASTE">WASTE</option>
                <option value="RETURN">RETURN</option>
              </select>
              <button type="button" onClick={() => { setMovQ(''); setMovType(''); setMovFrom(''); setMovTo(''); }} className="touch px-3 rounded-2xl border border-line bg-surface text-xs font-bold">Limpiar filtros</button>
            </div>
            <div className="flex flex-wrap gap-2">
              <label className="flex items-center gap-2 text-[11px] font-bold text-muted">Desde <input type="date" value={movFrom} onChange={(e) => setMovFrom(e.target.value)} className="pill px-2 py-2 text-xs font-semibold text-ink bg-surface outline-none" /></label>
              <label className="flex items-center gap-2 text-[11px] font-bold text-muted">Hasta <input type="date" value={movTo} onChange={(e) => setMovTo(e.target.value)} className="pill px-2 py-2 text-xs font-semibold text-ink bg-surface outline-none" /></label>
            </div>
          </div>
          <div className="card divide-y divide-line overflow-hidden">
            {movements.length === 0 && <p className="p-6 text-sm text-muted text-center">Sin movimientos</p>}
            {movements.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => openDetail(m)}
                className="w-full touch p-4 flex items-center justify-between gap-3 text-left hover:bg-surface2"
              >
                <div className="min-w-0">
                  <div className="text-sm font-bold truncate">
                    {m.isGroup ? `${m.title} · ${m.itemCount} ítems` : (m.targetName ?? `${m.type} · ${m.targetType} #${m.ingredientId ?? m.productId}`)}
                  </div>
                  <div className="text-[11px] text-muted truncate">
                    {m.isGroup ? 'Actualización masiva' : m.type} · {m.userName ?? 'Sistema'} · {new Date(m.createdAt).toLocaleString('es-CO')}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  {m.isGroup ? (
                    <span className="pill px-2 py-1 text-[11px] font-bold">Ver detalle</span>
                  ) : (
                    <>
                      <div className={`text-sm font-extrabold ${m.delta < 0 ? 'text-danger' : 'text-ok'}`}>
                        {m.delta > 0 ? '+' : ''}{m.delta} <span className="text-[10px] font-normal text-muted">{m.unit}</span>
                      </div>
                      <div className="text-[11px] text-muted">Saldo {m.stockAfter}</div>
                    </>
                  )}
                </div>
              </button>
            ))}
          </div>
        </>
      )}

      {(detail || detailLoading) && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-end md:items-center justify-center p-0 md:p-4" onClick={() => setDetail(null)}>
          <div className="bg-surface border border-line w-full md:max-w-lg max-h-[90dvh] rounded-t-3xl md:rounded-3xl flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-line">
              <div>
                <h2 className="font-extrabold">Detalle del movimiento</h2>
                {detail && (
                  <p className="text-[11px] text-muted">
                    {detail.group.userName} · {new Date(detail.group.createdAt).toLocaleString('es-CO')} · {detail.group.reference ?? detail.group.type}
                  </p>
                )}
              </div>
              <button type="button" onClick={() => setDetail(null)} className="touch rounded-xl flex items-center justify-center shrink-0 hover:bg-surface2" aria-label="Cerrar"><X size={20} /></button>
            </div>
            <div className="p-5 overflow-y-auto space-y-2 flex-1">
              {detailLoading && <p className="text-sm text-muted text-center">Cargando...</p>}
              {detail?.items?.map((item) => (
                <div key={item.id} className="rounded-2xl bg-surface2 p-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-bold truncate">{item.targetName}</div>
                    <div className="text-[11px] text-muted">{item.stockBefore} → {item.stockAfter} {item.unit} · {item.type}</div>
                  </div>
                  <div className={`text-base font-extrabold shrink-0 ${item.delta < 0 ? 'text-danger' : 'text-ok'}`}>
                    {item.delta > 0 ? '+' : ''}{item.delta} {item.unit}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
