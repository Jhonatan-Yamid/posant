'use client';

import { Fragment, useCallback, useEffect, useState } from 'react';
import { BarChart3, ChevronDown, ChevronRight, TrendingUp, TrendingDown } from 'lucide-react';

const money = (n) => `$${Number(n ?? 0).toLocaleString('es-CO', { maximumFractionDigits: 2 })}`;
const weekday = (key) =>
  new Date(`${key}T12:00:00`).toLocaleDateString('es-CO', { weekday: 'short' });
const shortDate = (key) => (key ?? '').slice(5);

const RANGES = [
  { days: 7, label: '7 días' },
  { days: 14, label: '14 días' },
  { days: 30, label: '30 días' },
  { days: 60, label: '2 meses' },
];
const MA_WINDOWS = [3, 7, 14];

function SalesTrendChart({ rows, maWindow, activeIndex, onSelect }) {
  if (rows.length === 0) return <p className="text-sm text-muted text-center py-4">Sin datos en el rango.</p>;
  const chartW = Math.max(340, rows.length * 30);
  const chartH = 210;
  const pad = { top: 14, right: 6, bottom: 28, left: 6 };
  const plotW = chartW - pad.left - pad.right;
  const plotH = chartH - pad.top - pad.bottom;
  const maxVal = Math.max(1, ...rows.map((d) => Math.max(d.totalVentas, d.promedioMovil ?? 0)));
  const slot = plotW / rows.length;
  const barW = Math.max(6, slot * 0.62);
  const xBar = (i) => pad.left + i * slot + (slot - barW) / 2;
  const xCenter = (i) => pad.left + i * slot + slot / 2;
  const yVal = (v) => pad.top + plotH - (Number(v) / maxVal) * plotH;
  const maPoints = rows
    .map((d, i) => (d.promedioMovil == null ? null : `${xCenter(i)},${yVal(d.promedioMovil)}`))
    .filter(Boolean)
    .join(' ');
  const labelStep = Math.max(1, Math.ceil(rows.length / 9));

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-4 text-[11px] text-muted">
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-3 h-3 rounded-sm" style={{ background: 'var(--ok)' }} /> Ventas diarias
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-4 h-0.5" style={{ background: 'var(--accent)' }} /> Promedio móvil {maWindow}d
        </span>
      </div>
      <div className="overflow-x-auto -mx-1 px-1">
        <svg width={chartW} height={chartH} viewBox={`0 0 ${chartW} ${chartH}`} role="img" aria-label="Total de Ventas y Tendencia">
          {[0, 0.5, 1].map((f) => {
            const y = pad.top + plotH * (1 - f);
            return (
              <line
                key={f}
                x1={pad.left}
                x2={chartW - pad.right}
                y1={y}
                y2={y}
                stroke="var(--line)"
                strokeWidth="1"
                strokeDasharray={f === 0 ? undefined : '3 4'}
              />
            );
          })}
          {rows.map((d, i) => {
            const top = yVal(d.totalVentas);
            return (
              <rect
                key={d.date}
                x={xBar(i)}
                y={top}
                width={barW}
                height={Math.max(1, pad.top + plotH - top)}
                rx="3"
                fill="var(--ok)"
                opacity={activeIndex == null || activeIndex === i ? 0.95 : 0.45}
              />
            );
          })}
          {maPoints && (
            <polyline
              points={maPoints}
              fill="none"
              stroke="var(--accent)"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          {rows.map((d, i) =>
            i % labelStep === 0 || i === rows.length - 1 ? (
              <text
                key={d.date}
                x={xCenter(i)}
                y={chartH - 8}
                textAnchor="middle"
                fontSize="9"
                fill="var(--muted)"
              >
                {shortDate(d.date)}
              </text>
            ) : null
          )}
          {rows.map((d, i) => (
            <rect
              key={`hit-${d.date}`}
              x={pad.left + i * slot}
              y={pad.top}
              width={slot}
              height={plotH + pad.bottom}
              fill="transparent"
              role="button"
              tabIndex={0}
              aria-label={`${d.date}: ventas ${money(d.totalVentas)}, promedio móvil ${d.promedioMovil == null ? 'sin dato' : money(d.promedioMovil)}`}
              onMouseEnter={() => onSelect(i)}
              onFocus={() => onSelect(i)}
              onClick={() => onSelect(i)}
              onKeyDown={(e) => e.key === 'Enter' && onSelect(i)}
            />
          ))}
        </svg>
      </div>
    </div>
  );
}

export default function ReportsScreen() {
  const [rangeDays, setRangeDays] = useState(30);
  const [maWindow, setMaWindow] = useState(7);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [activeCategory, setActiveCategory] = useState('');
  const [hoveredDay, setHoveredDay] = useState(null);
  const [openDay, setOpenDay] = useState(null);
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const params = new URLSearchParams({ mode: 'daily', rangeDays: String(rangeDays), maWindow: String(maWindow) });
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    const res = await fetch(`/api/reports?${params}`);
    if (!res.ok) {
      setError((await res.json()).error?.message ?? 'No se pudo cargar el reporte');
      return;
    }
    setError('');
    setReport(await res.json());
    setHoveredDay(null);
    setOpenDay(null);
  }, [rangeDays, maWindow, from, to]);

  useEffect(() => {
    Promise.resolve().then(() => { load(); });
  }, [load]);

  const daily = report?.dailyReport ?? [];
  const categories = report?.byCategory ?? [];
  const effectiveCategory =
    categories.find((c) => c.category === activeCategory)?.category ??
    categories[0]?.category ??
    '';
  const visibleCategories = effectiveCategory
    ? categories.filter((c) => c.category === effectiveCategory)
    : categories;
  const selectedDay = hoveredDay != null ? daily[hoveredDay] : null;
  const rangeTotal = daily.reduce((s, d) => s + Number(d.totalVentas ?? 0), 0);
  const dailyAverage = daily.length ? rangeTotal / daily.length : 0;

  return (
    <div className="space-y-4 pb-4">
      <h1 className="text-2xl font-extrabold tracking-tight flex items-center gap-2"><BarChart3 size={20} /> Reportes</h1>
      {error && <div className="rounded-2xl bg-danger/10 text-danger px-4 py-2 text-xs">{error}</div>}

      <div className="card p-4 space-y-3">
        <div className="text-xs font-bold text-muted">Periodo del reporte</div>
        <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
          {RANGES.map((r) => (
            <button
              key={r.days}
              type="button"
              onClick={() => { setRangeDays(r.days); setFrom(''); setTo(''); }}
              className={`touch shrink-0 px-4 rounded-2xl text-xs font-bold border ${
                rangeDays === r.days && !from && !to ? 'bg-accent text-accentink border-accent' : 'bg-surface2 border-line'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="pill touch px-3 text-sm" aria-label="Desde" />
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="pill touch px-3 text-sm" aria-label="Hasta" />
        </div>
      </div>

      {report && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {[
              ['Ventas cobradas', String(report.totals.salesCount)],
              ['Total', money(report.totals.total)],
              ['Fondo inicial', money(report.totals.openingCash)],
              ['Efectivo', money(report.totals.cash)],
              ['Datáfono', money(report.totals.card)],
              ['Transferencia', money(report.totals.transfer)],
            ].map(([label, value]) => (
              <div key={label} className="card p-3">
                <div className="text-[11px] text-muted">{label}</div>
                <div className="font-extrabold text-base truncate">{value}</div>
              </div>
            ))}
          </div>

          <div className="card p-4 space-y-3">
            <h2 className="font-extrabold text-sm">Por categoría</h2>
            {categories.length === 0 && <p className="text-sm text-muted text-center py-4">Sin categorías activas.</p>}
            {categories.length > 0 && (
              <>
                <div className="flex gap-2 overflow-x-auto pb-1 -mx-3 px-3">
                  {categories.map((c) => (
                    <button
                      key={c.category}
                      type="button"
                      onClick={() => setActiveCategory(c.category)}
                      className={`touch shrink-0 px-4 rounded-2xl text-xs font-bold border ${
                        effectiveCategory === c.category ? 'bg-accent text-accentink border-accent' : 'bg-surface border-line'
                      }`}
                    >
                      {c.category}
                    </button>
                  ))}
                </div>
                {visibleCategories.map((c) => (
                  <div key={c.category} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-extrabold pt-1">
                      <span>{c.category}</span>
                      <span>{c.quantity} und · {money(c.revenue)}</span>
                    </div>
                    <div className="divide-y divide-line rounded-2xl bg-surface2 px-3">
                      {c.products.map((p, idx) => (
                        <div key={`${p.id ?? 'extra'}-${p.name}-${idx}`} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                          <span className="font-semibold truncate">{p.name}</span>
                          <span className="shrink-0 text-xs text-muted">
                            {p.quantity} und
                          </span>
                          <span className="font-extrabold shrink-0">{money(p.revenue)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </>
            )}
          </div>

          <div className="card p-4 space-y-4">
            <div className="space-y-3">
              <h2 className="font-extrabold text-base">Ventas Diarias</h2>
              <div className="flex flex-wrap gap-2 items-center">
                <div className="flex gap-1.5 flex-wrap">
                  {RANGES.map((r) => (
                    <button
                      key={r.days}
                      type="button"
                      onClick={() => { setRangeDays(r.days); setFrom(''); setTo(''); }}
                      className={`touch px-3 rounded-2xl text-xs font-bold border ${
                        rangeDays === r.days && !from && !to ? 'bg-accent text-accentink border-accent' : 'bg-surface2 border-line'
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
                <div className="flex gap-1.5 items-center">
                  <span className="text-[11px] text-muted">Promedio móvil</span>
                  {MA_WINDOWS.map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setMaWindow(w)}
                      className={`touch px-3 rounded-2xl text-xs font-bold border ${
                        maWindow === w ? 'bg-accent text-accentink border-accent' : 'bg-surface2 border-line'
                      }`}
                    >
                      {w}d
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="rounded-2xl bg-ok/10 border border-ok/30 p-3 grid grid-cols-3 gap-2 text-center">
              {[
                ['Total del rango', money(rangeTotal)],
                ['Promedio diario', money(dailyAverage)],
                ['Rango analizado', `${daily.length} días`],
              ].map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <div className="text-[10px] text-muted truncate">{label}</div>
                  <div className="text-sm font-extrabold truncate" style={{ color: 'var(--ok)' }}>{value}</div>
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <h3 className="font-extrabold text-sm">Total de Ventas y Tendencia</h3>
              {selectedDay && (
                <div className="rounded-2xl bg-surface2 border border-line px-3 py-2 text-xs flex flex-wrap gap-x-4 gap-y-1">
                  <span className="font-extrabold">{selectedDay.date}</span>
                  <span>Ventas Diarias: <b>{money(selectedDay.totalVentas)}</b></span>
                  <span>Promedio Móvil: <b>{selectedDay.promedioMovil == null ? '-' : money(selectedDay.promedioMovil)}</b></span>
                </div>
              )}
              <SalesTrendChart rows={daily} maWindow={maWindow} activeIndex={hoveredDay} onSelect={setHoveredDay} />
            </div>

            <div className="space-y-2">
              <h3 className="font-extrabold text-sm">Detalle Diario</h3>
              <div className="overflow-x-auto -mx-1 px-1">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="text-muted text-left border-b border-line">
                      <th className="py-2 pr-2 font-bold">Fecha</th>
                      <th className="py-2 px-2 font-bold text-right">Total Ventas</th>
                      <th className="py-2 px-2 font-bold text-right">Promedio Móvil</th>
                      <th className="py-2 pl-2 font-bold text-right">% Variación</th>
                    </tr>
                  </thead>
                  <tbody>
                    {daily.map((d, idx) => {
                      const isOpen = openDay === d.date;
                      const cierre = d.cierre;
                      return (
                        <Fragment key={d.date}>
                          <tr
                            onClick={() => setOpenDay(isOpen ? null : d.date)}
                            className="border-b border-line cursor-pointer hover:bg-surface2"
                          >
                            <td className="py-2.5 pr-2 font-semibold whitespace-nowrap">
                              <span className="inline-flex items-center gap-1">
                                {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                                {d.date}
                              </span>
                              <span className="block text-[10px] text-muted capitalize pl-4">{weekday(d.date)}</span>
                            </td>
                            <td className="py-2.5 px-2 text-right font-bold whitespace-nowrap">{money(d.totalVentas)}</td>
                            <td className="py-2.5 px-2 text-right whitespace-nowrap">
                              {d.promedioMovil == null ? '-' : money(d.promedioMovil)}
                            </td>
                            <td className="py-2.5 pl-2 text-right font-bold whitespace-nowrap">
                              {d.variacionPct == null ? '-' : (
                                <span className="inline-flex items-center gap-0.5" style={{ color: d.variacionPct >= 0 ? 'var(--ok)' : 'var(--danger)' }}>
                                  {d.variacionPct >= 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
                                  {d.variacionPct > 0 ? '+' : ''}{d.variacionPct.toLocaleString('es-CO')}%
                                </span>
                              )}
                            </td>
                          </tr>
                          {isOpen && (
                            <tr className="border-b border-line">
                              <td colSpan={4} className="py-3">
                                <div className="rounded-2xl bg-surface2 p-3 space-y-2">
                                  <div className="flex items-center justify-between font-extrabold text-xs">
                                    <span>Cierre del día {d.date}</span>
                                    <span>{cierre?.closedAt ? 'Cerrado' : 'Sesión abierta'}</span>
                                  </div>
                                  {cierre ? (
                                    <>
                                      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px]">
                                        <span className="text-muted">Fondo inicial</span>
                                        <span className="text-right font-bold">{money(cierre.fondoInicial)}</span>
                                        <span className="text-muted">Esperado efectivo</span>
                                        <span className="text-right">{money(cierre.expectedCash)}</span>
                                        <span className="text-muted">Declarado efectivo</span>
                                        <span className="text-right">{cierre.declaredCash == null ? '-' : money(cierre.declaredCash)}</span>
                                        <span className="text-muted">Esperado datáfono</span>
                                        <span className="text-right">{money(cierre.expectedCard)}</span>
                                        <span className="text-muted">Declarado datáfono</span>
                                        <span className="text-right">{cierre.declaredCard == null ? '-' : money(cierre.declaredCard)}</span>
                                        <span className="text-muted">Esperado transferencia</span>
                                        <span className="text-right">{money(cierre.expectedTrans)}</span>
                                        <span className="text-muted">Declarado transferencia</span>
                                        <span className="text-right">{cierre.declaredTrans == null ? '-' : money(cierre.declaredTrans)}</span>
                                        <span className="text-muted">Ventas del día</span>
                                        <span className="text-right">{d.salesCount}</span>
                                        <span className="text-muted">Total ventas</span>
                                        <span className="text-right font-bold">{money(d.totalVentas)}</span>
                                        <span className="text-muted">Diferencia</span>
                                        <span className="text-right font-bold">{money(cierre.differenceCash ?? 0)}</span>
                                      </div>
                                      {cierre.notes && <div className="text-[10px] text-muted">{cierre.notes}</div>}
                                    </>
                                  ) : (
                                    <div className="text-[11px] text-muted">
                                      Sin sesión de caja registrada · {d.salesCount} ventas · {money(d.totalVentas)}
                                    </div>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
