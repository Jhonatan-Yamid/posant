'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Search, Eye, Trash2, Wallet, Share2, X, ChevronRight } from 'lucide-react';
import { can } from '@/config/permissions';
import { useApp } from '@/ui/layout/AppProvider';

const money = (n) => `$${Number(n ?? 0).toLocaleString('es-CO')}`;
const STATUS = { OPEN: 'Abierta', PAID: 'Cobrada', VOIDED: 'Anulada' };

const localTodayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export default function SalesScreen() {
  const { role } = useApp();
  const [date, setDate] = useState(localTodayKey);
  const [items, setItems] = useState([]);
  const [totals, setTotals] = useState(null);
  const [detail, setDetail] = useState(null);
  const [ticket, setTicket] = useState(null);
  const [notice, setNotice] = useState('');
  const [paying, setPaying] = useState(null);
  const [cashReceived, setCashReceived] = useState('');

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

  const openDetail = async (sale) => {
    setDetail(sale);
    const r = await fetch(`/api/sales/${sale.id}/ticket`);
    if (r.ok) setTicket(await r.json());
  };

  const voidSale = async (sale) => {
    const reason = window.prompt(`Motivo de anulación de venta #${sale.id}:`, 'Error de registro');
    if (reason == null) return;
    const res = await fetch(`/api/sales/${sale.id}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason }),
    });
    const data = await res.json();
    if (!res.ok) { setNotice(data.error?.message ?? 'No se pudo anular'); return; }
    setNotice(`Venta #${sale.id} anulada y stock repuesto`);
    setDetail(null);
    load();
  };

  const submitPay = async () => {
    const res = await fetch(`/api/sales/${paying.id}/pay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paymentType: 'CASH', cashReceived: Number(cashReceived || 0) }),
    });
    const d = await res.json();
    if (!res.ok) { setNotice(d.error?.message ?? 'Error al cobrar'); return; }
    setPaying(null);
    setNotice(`Cobrada #${d.item.id} · cambio ${money(d.item.changeAmount)}`);
    load();
  };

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

      <div className="card divide-y divide-line overflow-hidden">
        {items.length === 0 && <p className="p-6 text-sm text-muted text-center">No hay ventas en esta fecha.</p>}
        {items.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => openDetail(s)}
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
                {s.orderType} {s.table ? `· Mesa ${s.table}` : ''} · {s.paymentType} · {new Date(s.createdAt).toLocaleTimeString('es-CO')}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="font-extrabold text-sm">{money(s.totalAmount)}</span>
              <ChevronRight size={17} className="text-muted" />
            </div>
          </button>
        ))}
      </div>

      {detail && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-end md:items-center justify-center p-0 md:p-4">
          <div className="bg-surface border border-line w-full md:max-w-lg max-h-[92dvh] rounded-t-3xl md:rounded-3xl flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-line">
              <h2 className="font-extrabold">Venta #{detail.id} · {STATUS[detail.status]}</h2>
              <button type="button" onClick={() => setDetail(null)} className="touch rounded-xl" aria-label="Cerrar"><X size={20} /></button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              <div className="text-xs text-muted">
                {detail.orderType} {detail.table ? `· Mesa ${detail.table}` : ''} {detail.game ? `· ${detail.game.name}` : ''}
                {detail.generalObservation ? ` · ${detail.generalObservation}` : ''}
              </div>
              <div className="divide-y divide-line rounded-2xl border border-line">
                {detail.products.map((sp) => (
                  <div key={sp.id} className="p-3 text-sm">
                    <div className="flex justify-between gap-2 font-semibold">
                      <span>{sp.quantity}x {sp.product?.name}</span>
                      <span>{money(sp.quantity * sp.unitPrice + sp.additions.reduce((s, a) => s + a.price, 0) * sp.quantity)}</span>
                    </div>
                    {sp.additions.length > 0 && <div className="text-xs text-muted">+ {sp.additions.map((a) => a.name).join(', ')}</div>}
                    {sp.observation && <div className="text-xs text-muted">“{sp.observation}”</div>}
                  </div>
                ))}
              </div>
              <div className="flex justify-between font-extrabold text-lg">
                <span>Total</span><span>{money(detail.totalAmount)}</span>
              </div>
              {detail.status === 'PAID' && detail.paymentType === 'CASH' && (
                <div className="text-xs text-muted flex justify-between">
                  <span>Recibido {money(detail.cashReceived)}</span>
                  <span>Cambio {money(detail.changeAmount)}</span>
                </div>
              )}
              {ticket && (
                <pre className="rounded-2xl bg-surface2 p-3 text-[11px] whitespace-pre-wrap font-mono">{ticket.text}</pre>
              )}
            </div>
            <div className="p-4 border-t border-line flex flex-wrap gap-2">
              {ticket && (
                <a
                  href={ticket.whatsappUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="touch px-4 rounded-2xl bg-surface2 border border-line flex items-center gap-1.5 text-xs font-bold"
                >
                  <Share2 size={15} /> WhatsApp
                </a>
              )}
              {detail.status === 'OPEN' && (
                <button
                  type="button"
                  onClick={() => { setPaying(detail); setCashReceived(String(Math.ceil(detail.totalAmount / 1000) * 1000)); }}
                  className="touch px-4 rounded-2xl bg-accent text-accentink flex items-center gap-1.5 text-xs font-bold"
                >
                  <Wallet size={15} /> Cobrar
                </button>
              )}
              {can(role, 'sales:update') && detail.status === 'OPEN' && (
                <Link href={`/pos?sale=${detail.id}`} className="touch px-4 rounded-2xl bg-surface2 border border-line flex items-center gap-1.5 text-xs font-bold">
                  Editar comanda
                </Link>
              )}
              {can(role, 'sales:void') && detail.status !== 'VOIDED' && (
                <button
                  type="button"
                  onClick={() => voidSale(detail)}
                  className="touch px-4 rounded-2xl bg-danger/10 text-danger flex items-center gap-1.5 text-xs font-bold ml-auto"
                >
                  <Trash2 size={15} /> Anular
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {paying && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-surface border border-line w-full max-w-sm rounded-3xl p-5 space-y-4">
            <h2 className="font-extrabold">Cobrar venta #{paying.id}</h2>
            <div className="text-sm">Total: <b>{money(paying.totalAmount)}</b></div>
            <input
              type="number"
              value={cashReceived}
              onChange={(e) => setCashReceived(e.target.value)}
              placeholder="Efectivo recibido"
              className="w-full rounded-2xl bg-surface2 border border-line px-4 py-3 text-base font-bold"
            />
            <div className="text-sm">Cambio: <b>{money(Math.max(0, Number(cashReceived) - paying.totalAmount))}</b></div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setPaying(null)} className="touch flex-1 rounded-2xl bg-surface2 font-semibold">Cancelar</button>
              <button type="button" onClick={submitPay} className="touch flex-1 rounded-2xl bg-accent text-accentink font-bold">Cobrar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
