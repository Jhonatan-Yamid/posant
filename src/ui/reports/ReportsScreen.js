'use client';

import { useCallback, useEffect, useState } from 'react';
import { BarChart3 } from 'lucide-react';

const money = (n) => `$${Number(n ?? 0).toLocaleString('es-CO')}`;
const today = () => new Date().toISOString().slice(0, 10);
const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);

export default function ReportsScreen() {
  const [mode, setMode] = useState('daily');
  const [from, setFrom] = useState(daysAgo(30));
  const [to, setTo] = useState(today());
  const [category, setCategory] = useState('');
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const params = new URLSearchParams({ mode, from, to });
    if (category) params.set('category', category);
    const res = await fetch(`/api/reports?${params}`);
    if (!res.ok) {
      setError((await res.json()).error?.message ?? 'No se pudo cargar el reporte');
      return;
    }
    setError('');
    setReport(await res.json());
  }, [mode, from, to, category]);

  useEffect(() => {
    Promise.resolve().then(() => { load(); });
  }, [load]);

  const max = Math.max(1, ...(report?.series ?? []).map((s) => s.total));

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold tracking-tight flex items-center gap-2"><BarChart3 size={20} /> Reportes</h1>
      {error && <div className="rounded-2xl bg-danger/10 text-danger px-4 py-2 text-xs">{error}</div>}

      <div className="card p-4 space-y-3">
        <div className="flex gap-2">
          {[
            ['daily', 'Diario'],
            ['monthly', 'Mensual'],
          ].map(([m, label]) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`touch px-5 rounded-2xl text-xs font-bold ${mode === m ? 'bg-accent text-accentink' : 'bg-surface2'}`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="pill touch px-3 text-sm" />
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="pill touch px-3 text-sm" />
          <input
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Filtrar categoría"
            className="pill touch px-4 text-sm flex-1 min-w-[140px]"
          />
        </div>
      </div>

      {report && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              ['Ventas cobradas', String(report.totals.salesCount)],
              ['Total', money(report.totals.total)],
              ['Efectivo', money(report.totals.cash)],
              ['Datáfono / Transf.', money(report.totals.card + report.totals.transfer)],
            ].map(([label, value]) => (
              <div key={label} className="card p-3">
                <div className="text-[11px] text-muted">{label}</div>
                <div className="font-extrabold text-base truncate">{value}</div>
              </div>
            ))}
          </div>

          <div className="card p-4 space-y-3">
            <h2 className="font-extrabold text-sm">Evolución de ventas</h2>
            {report.series.length === 0 && <p className="text-sm text-muted text-center py-4">Sin datos en el rango.</p>}
            <div className="space-y-2">
              {report.series.slice(-30).map((s) => (
                <div key={s.key} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold">{s.key}</span>
                    <span className="text-muted">{s.salesCount} ventas · <b className="text-ink">{money(s.total)}</b></span>
                  </div>
                  <div className="h-2 rounded-full bg-surface2 overflow-hidden">
                    <div className="h-full rounded-full bg-accent" style={{ width: `${Math.round((s.total / max) * 100)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="card p-4 space-y-3">
            <h2 className="font-extrabold text-sm">Por categoría</h2>
            {report.byCategory.length === 0 && <p className="text-sm text-muted text-center py-4">Sin datos.</p>}
            <div className="divide-y divide-line">
              {report.byCategory.map((c) => (
                <div key={c.category} className="py-2.5 flex items-center justify-between text-sm">
                  <span className="font-semibold">{c.category} <span className="text-xs text-muted">({c.quantity} und)</span></span>
                  <span className="font-extrabold">{money(c.revenue)}</span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
