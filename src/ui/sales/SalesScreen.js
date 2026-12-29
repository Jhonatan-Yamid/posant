'use client';

import { useCallback, useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { can } from '@/config/permissions';
import { useApp } from '@/ui/layout/AppProvider';
import SaleCheckoutModal from '@/ui/sales/SaleCheckoutModal';

const money = (n) => `$${Number(n ?? 0).toLocaleString('es-CO')}`;
const STATUS = { OPEN: 'Abierta', PAID: 'Cobrada', VOIDED: 'Anulada' };
const PILLS = [
  { value: 'OPEN', label: 'Ventas activas', activeClass: 'bg-accent text-accentink border-accent' },
  { value: 'PAID', label: 'Cobradas', activeClass: 'bg-ok/15 text-ok border-ok' },
  { value: 'VOIDED', label: 'Anuladas', activeClass: 'bg-danger/15 text-danger border-danger' },
];

const localTodayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export default function SalesScreen() {
  const { role } = useApp();
  const [date, setDate] = useState(localTodayKey);
  const [statusFilter, setStatusFilter] = useState('OPEN');
  const [items, setItems] = useState([]);
  const [totals, setTotals] = useState(null);
  const [selectedSale, setSelectedSale] = useState(null);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    const r = await fetch(`/api/sales?date=${date}&limit=200`);
    const d = await r.json();
    setItems(d.items ?? []);
    if (can(role, 'sales:totals')) {
      const t = await fetch(`/api/sales/today?date=${date}`).then((x) => x.json());
      setTotals(t);
    }
  }, [date, role]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) load().catch(() => {});
    });
    return () => { active = false; };
  }, [load]);

  const counts = {
    OPEN: items.filter((s) => s.status === 'OPEN').length,
    PAID: items.filter((s) => s.status === 'PAID').length,
    VOIDED: items.filter((s) => s.status === 'VOIDED').length,
  };
  const visibleItems = items.filter((s) => s.status === statusFilter);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-extrabold tracking-tight">Ventas del día</h1>
        <div className="flex flex-col items-end gap-1">
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="pill touch px-4 text-sm"
          />
          <span className="text-[10px] text-muted">Día operativo 05:00–05:00</span>
        </div>
      </div>

      {notice && <div className="rounded-2xl bg-accent/30 border border-line px-4 py-2 text-xs font-medium">{notice}</div>}

      {totals && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {[
            ['Total del día', money(totals.total)],
            ['Ventas cobradas', String(totals.count)],
            ['Efectivo', money(totals.byMethod?.CASH)],
            ['Otros', money((totals.byMethod?.CARD ?? 0) + (totals.byMethod?.TRANSFER ?? 0))],
          ].map(([label, value]) => (
            <div key={label} className="card p-3">
              <div className="text-[11px] text-muted">{label}</div>
              <div className="font-extrabold text-base">{value}</div>
            </div>
          ))}
        </div>
      )}

      {/* 3 pills de estado: filtrado instantáneo sobre el mismo día operativo */}
      <div className="flex gap-2 overflow-x-auto pb-1 -mx-3 px-3">
        {PILLS.map((pill) => (
          <button
            key={pill.value}
            type="button"
            onClick={() => setStatusFilter(pill.value)}
            className={`touch shrink-0 px-4 rounded-2xl text-xs font-bold border flex items-center gap-2 ${
              statusFilter === pill.value ? pill.activeClass : 'bg-surface border-line'
            }`}
          >
            {pill.label}
            <span className="text-[11px] opacity-80">{counts[pill.value]}</span>
          </button>
        ))}
      </div>

      <div className="card divide-y divide-line overflow-hidden">
        {visibleItems.length === 0 && (
          <p className="p-6 text-sm text-muted text-center">
            No hay {PILLS.find((p) => p.value === statusFilter)?.label.toLowerCase()} en esta fecha.
          </p>
        )}
        {visibleItems.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setSelectedSale(s)}
            className="w-full touch flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-surface2"
          >
            <div className="min-w-0">
              <div className="font-bold text-sm flex items-center gap-2">
                Venta #{s.id}
                <span className={`text-[10px] px-2 py-0.5 rounded-lg ${
                  s.status === 'PAID' ? 'bg-ok/15 text-ok' : s.status === 'VOIDED' ? 'bg-danger/15 text-danger' : 'bg-accent/40'
                }`}>{STATUS[s.status]}</span>
              </div>
              <div className="text-[11px] text-muted truncate">
                {s.orderType} {s.table ? `· ${s.table}` : ''} · {s.paymentType} · {new Date(s.createdAt).toLocaleTimeString('es-CO')}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="font-extrabold text-sm">{money(s.totalAmount)}</span>
              <ChevronRight size={17} className="text-muted" />
            </div>
          </button>
        ))}
      </div>

      {selectedSale && (
        <SaleCheckoutModal
          key={selectedSale.id}
          sale={selectedSale}
          role={role}
          showOrderActions
          onClose={() => setSelectedSale(null)}
          onPaid={(paid) => {
            setNotice(`Cobrada #${paid.id} · cambio ${money(paid.changeAmount)}`);
            load();
          }}
          onVoided={(voided) => {
            const id = typeof voided === 'object' ? voided.id : voided;
            setNotice(`Venta #${id} anulada y stock repuesto`);
            load();
          }}
        />
      )}
    </div>
  );
}
