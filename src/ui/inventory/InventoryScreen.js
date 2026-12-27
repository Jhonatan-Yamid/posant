'use client';

import { useCallback, useEffect, useState } from 'react';
import { Search, Plus, Minus, History, X, AlertTriangle } from 'lucide-react';
import { useApp } from '@/ui/layout/AppProvider';

export default function InventoryScreen() {
  const { tenant } = useApp();
  const [tab, setTab] = useState('stock');
  const [rows, setRows] = useState([]);
  const [q, setQ] = useState('');
  const [lowOnly, setLowOnly] = useState(false);
  const [movements, setMovements] = useState([]);
  const [adjusting, setAdjusting] = useState(null);
  const [delta, setDelta] = useState('');
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (lowOnly) params.set('lowOnly', 'true');
    const [inv, mov] = await Promise.all([
      fetch(`/api/inventory?${params}`).then((r) => r.json()),
      fetch('/api/inventory/movements?limit=60').then((r) => r.json()),
    ]);
    setRows(Array.isArray(inv) ? inv : []);
    setMovements(mov.items ?? []);
  }, [q, lowOnly]);

  useEffect(() => {
    Promise.resolve().then(() => { load(); });
  }, [load]);

  const submitAdjust = async () => {
    setSaving(true);
    setNotice('');
    try {
      const res = await fetch('/api/inventory/adjust', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetType: adjusting.targetType,
          targetId: adjusting.id,
          delta: Number(delta),
          reason: reason || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message ?? 'No se pudo ajustar');
      setAdjusting(null);
      setDelta('');
      setReason('');
      setNotice('Ajuste registrado en kardex');
      load();
    } catch (e) {
      setNotice(e.message);
    } finally {
      setSaving(false);
    }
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

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setTab('stock')}
          className={`touch px-5 rounded-2xl text-sm font-bold ${tab === 'stock' ? 'bg-accent text-accentink' : 'bg-surface border border-line'}`}
        >
          Existencias
        </button>
        <button
          type="button"
          onClick={() => setTab('kardex')}
          className={`touch px-5 rounded-2xl text-sm font-bold flex items-center gap-2 ${tab === 'kardex' ? 'bg-accent text-accentink' : 'bg-surface border border-line'}`}
        >
          <History size={16} /> Kardex
        </button>
      </div>

      {tab === 'stock' ? (
        <>
          <div className="flex flex-wrap gap-2">
            <div className="pill flex items-center gap-2 px-4 flex-1 min-w-[200px]">
              <Search size={17} className="text-muted" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Buscar existencia..."
                className="bg-transparent outline-none py-3 w-full text-sm"
              />
            </div>
            <button
              type="button"
              onClick={() => setLowOnly((v) => !v)}
              className={`touch px-4 rounded-2xl text-xs font-bold border ${lowOnly ? 'bg-accent text-accentink border-accent' : 'bg-surface border-line'}`}
            >
              Solo mínimos
            </button>
          </div>

          <div className="grid gap-2.5">
            {rows.map((r) => (
              <div key={`${r.targetType}-${r.id}`} className="card p-4 flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-sm truncate">{r.name}</div>
                  <div className="text-[11px] text-muted">
                    {r.category} · {r.composed ? 'Compuesto (receta)' : 'Directo'} · Mín {r.minStock} {r.unit}
                  </div>
                  {r.composed && r.ingredients?.length > 0 && (
                    <div className="text-[11px] text-muted mt-1">
                      {r.ingredients.map((i) => `${i.name}: ${i.stock} ${i.unit} (x${i.quantity})`).join(' · ')}
                    </div>
                  )}
                </div>
                <div className="text-right shrink-0">
                  <div className={`text-base font-extrabold ${r.stock <= r.minStock ? 'text-danger' : ''}`}>
                    {r.stock} <span className="text-xs font-normal text-muted">{r.unit}</span>
                  </div>
                  <div className="flex items-center gap-1 mt-1">
                    <button
                      type="button"
                      onClick={() => { setAdjusting(r); setDelta('-1'); }}
                      className="touch rounded-xl bg-surface2 flex items-center justify-center"
                      aria-label="Restar stock"
                    >
                      <Minus size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => { setAdjusting(r); setDelta('1'); }}
                      className="touch rounded-xl bg-accent text-accentink flex items-center justify-center"
                      aria-label="Sumar stock"
                    >
                      <Plus size={15} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="card divide-y divide-line overflow-hidden">
          {movements.length === 0 && <p className="p-6 text-sm text-muted text-center">Sin movimientos</p>}
          {movements.map((m) => (
            <div key={m.id} className="p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-bold">{m.type} · {m.targetType} #{m.ingredientId ?? m.productId}</div>
                <div className="text-[11px] text-muted">{m.reference ?? ''} · {new Date(m.createdAt).toLocaleString('es-CO')}</div>
              </div>
              <div className="text-right shrink-0">
                <div className={`text-sm font-extrabold ${m.delta < 0 ? 'text-danger' : 'text-ok'}`}>
                  {m.delta > 0 ? '+' : ''}{m.delta}
                </div>
                <div className="text-[11px] text-muted">Saldo {m.stockAfter}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      {adjusting && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-end md:items-center justify-center p-0 md:p-4">
          <div className="bg-surface border border-line w-full md:max-w-sm rounded-t-3xl md:rounded-3xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-extrabold">Ajustar {adjusting.name}</h2>
              <button type="button" onClick={() => setAdjusting(null)} className="touch rounded-xl" aria-label="Cerrar"><X size={20} /></button>
            </div>
            <p className="text-xs text-muted">Stock actual: {adjusting.stock} {adjusting.unit}</p>
            <div>
              <label className="text-xs font-bold text-muted">Delta (+ o -)</label>
              <input
                type="number"
                step="0.01"
                value={delta}
                onChange={(e) => setDelta(e.target.value)}
                className="w-full rounded-2xl bg-surface2 border border-line px-4 py-3 text-base font-bold"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-muted">Motivo</label>
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Conteo físico, merma, reposición..."
                className="w-full rounded-2xl bg-surface2 border border-line px-4 py-3 text-sm"
              />
            </div>
            <button
              type="button"
              disabled={saving || !Number(delta)}
              onClick={submitAdjust}
              className="touch w-full rounded-2xl bg-accent text-accentink font-extrabold disabled:opacity-50"
            >
              {saving ? 'Guardando...' : 'Aplicar ajuste'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
