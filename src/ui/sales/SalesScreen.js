'use client';

import { useCallback, useEffect, useState } from 'react';
import { ChevronRight, MailCheck, RefreshCw, X } from 'lucide-react';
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
  const [transfersOpen, setTransfersOpen] = useState(false);
  const [transfers, setTransfers] = useState(null);
  const [transfersLoading, setTransfersLoading] = useState(false);
  const [transfersError, setTransfersError] = useState('');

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

  const checkTransfers = async () => {
    setTransfersOpen(true);
    setTransfersLoading(true);
    setTransfersError('');
    try {
      const res = await fetch('/api/transfers/recent');
      const d = await res.json();
      if (!res.ok) throw new Error(d.error?.message ?? 'No se pudieron leer las transferencias');
      setTransfers(d.transfers ?? []);
    } catch (err) {
      setTransfersError(err.message);
      setTransfers(null);
    } finally {
      setTransfersLoading(false);
    }
  };

  const counts = {
    OPEN: items.filter((s) => s.status === 'OPEN').length,
    PAID: items.filter((s) => s.status === 'PAID').length,
    VOIDED: items.filter((s) => s.status === 'VOIDED').length,
  };
  const visibleItems = items.filter((s) => s.status === statusFilter);

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <h1 className="text-2xl font-extrabold tracking-tight">Ventas del día</h1>
          <div className="flex flex-wrap items-center gap-2">
            {can(role, 'sales:read') && (
              <button
                type="button"
                onClick={checkTransfers}
                className="touch px-4 rounded-2xl bg-surface border border-line text-xs font-extrabold flex items-center gap-1.5"
              >
                <MailCheck size={16} /> Verificar transferencias
              </button>
            )}
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              title="Día operativo 05:00–05:00"
              className="pill touch px-4 text-sm"
            />
          </div>
        </div>
        <p className="text-[10px] text-muted">Día operativo 05:00–05:00</p>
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

      {transfersOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-end md:items-center justify-center p-0 md:p-4">
          <div className="bg-surface border border-line w-full md:max-w-lg max-h-[92dvh] rounded-t-3xl md:rounded-3xl flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-line">
              <div>
                <h2 className="font-extrabold text-sm flex items-center gap-2"><MailCheck size={16} /> Últimas transferencias</h2>
                <p className="text-[11px] text-muted">Leídas del correo de la empresa (máximo 5)</p>
              </div>
              <button
                type="button"
                onClick={() => setTransfersOpen(false)}
                className="touch rounded-xl flex items-center justify-center shrink-0 hover:bg-surface2"
                aria-label="Cerrar"
              ><X size={20} /></button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3 flex-1">
              {transfersLoading && <p className="text-sm text-muted text-center py-6">Consultando el correo...</p>}
              {!transfersLoading && transfersError && (
                <div className="space-y-3 rounded-2xl bg-danger/10 text-danger px-4 py-3 text-xs">
                  <p>{transfersError}</p>
                  {/configur/i.test(transfersError) && (
                    <a href="/settings" className="underline font-bold inline-block">Ir a Configuración</a>
                  )}
                </div>
              )}
              {!transfersLoading && !transfersError && transfers?.length === 0 && (
                <p className="text-sm text-muted text-center py-6">No se encontraron transferencias recientes.</p>
              )}
              {!transfersLoading && !transfersError && (transfers?.length ?? 0) > 0 && (
                <div className="divide-y divide-line rounded-2xl border border-line overflow-hidden">
                  {transfers.map((t) => (
                    <div key={`${t.uid ?? ''}-${t.transferredAt}-${t.amount}`} className="p-4 space-y-1">
                      <div className="flex items-start justify-between gap-3">
                        <span className="font-extrabold text-sm min-w-0 break-words">{t.senderName}</span>
                        <span className="font-extrabold text-sm shrink-0">{money(t.amount)}</span>
                      </div>
                      <div className="text-[11px] text-muted flex flex-wrap items-center gap-2">
                        <span>{new Date(t.transferredAt).toLocaleString('es-CO')}</span>
                        {t.source && <span className="pill px-2 py-0.5 text-[10px] font-bold">{t.source}</span>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            {!transfersLoading && (
              <div className="px-5 py-3 border-t border-line flex justify-end">
                <button
                  type="button"
                  onClick={checkTransfers}
                  className="touch px-4 rounded-2xl bg-surface2 border border-line text-xs font-bold flex items-center gap-1.5"
                >
                  <RefreshCw size={14} /> Actualizar
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
