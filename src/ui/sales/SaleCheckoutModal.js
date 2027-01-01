'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, Share2, Trash2, Wallet, X } from 'lucide-react';
import { can } from '@/config/permissions';
import { calculateChange, calculateSaleTotals, roundMoney } from '@/core/sales/pricing';
import { groupSaleProductsByCategory } from '@/core/sales/sale-summary';
import { formatTableLine } from '@/core/sales/table-reference';
import { autofillTransfer, formatThousands, parseThousands } from '@/core/sales/money-input';

const STATUS = { OPEN: 'Abierta', PAID: 'Cobrada', VOIDED: 'Anulada' };
const ORDER_LABELS = {
  DINE_IN: 'En mesa',
  TAKEAWAY: 'Para llevar',
  DELIVERY: 'Domicilio',
  MIXED: 'Mixto',
};
const PAY_METHODS = [
  { value: 'CASH', label: 'Efectivo' },
  { value: 'TRANSFER', label: 'Transferencia' },
  { value: 'CARD', label: 'Datáfono' },
  { value: 'MIXED', label: 'Mixto' },
];
const MIXED_FIELDS = [
  { method: 'CASH', label: 'Efectivo' },
  { method: 'TRANSFER', label: 'Transferencia' },
  { method: 'CARD', label: 'Datáfono' },
];

const money = (n) => `$${Number(n ?? 0).toLocaleString('es-CO')}`;

export default function SaleCheckoutModal({
  sale,
  role,
  showOrderActions = false,
  onClose,
  onPaid,
  onVoided,
}) {
  const [detail, setDetail] = useState(sale);
  const [ticket, setTicket] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [discountPercent, setDiscountPercent] = useState('0');
  const [paymentType, setPaymentType] = useState('CASH');
  const [cashReceived, setCashReceived] = useState(
    formatThousands(Math.ceil(Number(sale?.totalAmount ?? 0) / 1000) * 1000)
  );
  const [mixed, setMixed] = useState({
    CASH: '',
    TRANSFER: formatThousands(sale?.totalAmount ?? 0),
    CARD: '',
  });

  useEffect(() => {
    let active = true;
    fetch(`/api/sales/${sale.id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (active && d?.item) setDetail(d.item); })
      .catch(() => {});
    fetch(`/api/sales/${sale.id}/ticket`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (active && d) setTicket(d); })
      .catch(() => {});
    return () => { active = false; };
  }, [sale.id]);

  const isOpen = detail.status === 'OPEN';
  const canDiscount = can(role, 'sales:discount') && isOpen;
  const discountValue = Math.min(100, Math.max(0, Number(discountPercent) || 0));
  const pricing = useMemo(
    () => calculateSaleTotals(detail.products ?? [], {
      discountPercent: canDiscount ? discountValue : Number(detail.discountPercent ?? 0),
    }),
    [detail.products, detail.discountPercent, canDiscount, discountValue]
  );
  const finalTotal = canDiscount ? pricing.totalAmount : Number(detail.totalAmount ?? 0);
  const categories = useMemo(() => groupSaleProductsByCategory(detail.products ?? []), [detail.products]);
  const cashChange = paymentType === 'CASH' ? calculateChange(finalTotal, parseThousands(cashReceived), 'CASH') : 0;
  const mixedSum = roundMoney(MIXED_FIELDS.reduce((s, f) => s + parseThousands(mixed[f.method]), 0));
  const mixedDiff = roundMoney(mixedSum - finalTotal);

  const changePaymentType = (type) => {
    setPaymentType(type);
    setError('');
    if (type === 'CASH' && !cashReceived) {
      setCashReceived(formatThousands(Math.ceil(finalTotal / 1000) * 1000));
    }
    if (type === 'MIXED' && !mixed.CASH && !mixed.CARD && parseThousands(mixed.TRANSFER) === Number(detail.totalAmount ?? 0)) {
      setMixed({ CASH: '', TRANSFER: formatThousands(finalTotal), CARD: '' });
    }
  };

  const updateMixed = (method, raw) => {
    const text = formatThousands(raw);
    setMixed((prev) => {
      const next = { ...prev, [method]: text };
      // Autocompletado no bloqueante: solo al editar Efectivo, respetando Datáfono.
      if (method === 'CASH') {
        next.TRANSFER = formatThousands(
          autofillTransfer({
            total: finalTotal,
            cash: parseThousands(text),
            card: parseThousands(prev.CARD),
          })
        );
      }
      return next;
    });
  };

  const submitPayment = async () => {
    setBusy(true);
    setError('');
    try {
      const body = { paymentType };
      if (canDiscount) body.discountPercent = discountValue;
      if (paymentType === 'CASH') body.cashReceived = parseThousands(cashReceived);
      if (paymentType === 'MIXED') {
        body.payments = MIXED_FIELDS
          .map((f) => ({ method: f.method, amount: parseThousands(mixed[f.method]) }))
          .filter((p) => p.amount > 0);
      }
      const res = await fetch(`/api/sales/${detail.id}/pay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message ?? 'No se pudo cobrar');
      setDetail(data.item);
      fetch(`/api/sales/${data.item.id}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => { if (d?.item) setDetail(d.item); })
        .catch(() => {});
      fetch(`/api/sales/${data.item.id}/ticket`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => { if (d) setTicket(d); })
        .catch(() => {});
      onPaid?.(data.item);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const voidSale = async () => {
    const reason = window.prompt(`Motivo de anulación de venta #${detail.id}:`, 'Error de registro');
    if (reason == null) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/sales/${detail.id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message ?? 'No se pudo anular');
      onVoided?.(data.item ?? detail.id);
      onClose?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const tableLine = formatTableLine(detail.table);
  const showTicket = can(role, 'sales:print') || can(role, 'sales:share');

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end md:items-center justify-center p-0 md:p-4">
      <div className="bg-surface border border-line w-full md:max-w-lg max-h-[92dvh] rounded-t-3xl md:rounded-3xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-line">
          <h2 className="font-extrabold flex items-center gap-2">
            <Wallet size={18} /> Venta #{detail.id} · {STATUS[detail.status]}
          </h2>
          <button type="button" onClick={onClose} className="touch rounded-xl flex items-center justify-center shrink-0 hover:bg-surface2" aria-label="Cerrar">
            <X size={20} />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {error && (
            <div className="rounded-2xl bg-danger/10 text-danger px-4 py-3 text-xs flex items-start gap-2">
              <AlertTriangle size={16} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Ficha del pedido */}
          <div className="rounded-2xl bg-surface2 p-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
            <div>
              <div className="text-muted">Número de mesa / referencia</div>
              <div className="font-bold">{tableLine || '—'}</div>
            </div>
            <div>
              <div className="text-muted">Tipo de pedido</div>
              <div className="font-bold">{ORDER_LABELS[detail.orderType] ?? detail.orderType}</div>
            </div>
            {detail.game && (
              <div>
                <div className="text-muted">Juego de mesa</div>
                <div className="font-bold">{detail.game.name}</div>
              </div>
            )}
            {detail.orderType === 'DELIVERY' && detail.deliveryAddress && (
              <div className="col-span-2">
                <div className="text-muted">Dirección</div>
                <div className="font-bold">{detail.deliveryAddress}</div>
              </div>
            )}
            {detail.orderType === 'DELIVERY' && Number(detail.deliveryFee) > 0 && (
              <div>
                <div className="text-muted">Domicilio (informativo)</div>
                <div className="font-bold">{money(detail.deliveryFee)}</div>
                <div className="text-[11px] text-muted">No se suma al total</div>
              </div>
            )}
            {detail.generalObservation && (
              <div className="col-span-2">
                <div className="text-muted">Observaciones generales</div>
                <div className="font-bold whitespace-pre-wrap">{detail.generalObservation}</div>
              </div>
            )}
          </div>

          {/* Resumen agrupado por categorías */}
          <div className="space-y-3">
            <h3 className="font-extrabold text-xs text-muted uppercase tracking-wide">Resumen de la venta</h3>
            {categories.length === 0 && <p className="text-xs text-muted">Sin productos registrados.</p>}
            {categories.map((cat) => (
              <div key={cat.category} className="rounded-2xl border border-line overflow-hidden">
                <div className="flex items-center justify-between px-3 py-2 bg-surface2 text-xs font-extrabold">
                  <span>{cat.category}</span>
                  <span>{cat.units} {cat.units === 1 ? 'und' : 'unds'} · {money(cat.total)}</span>
                </div>
                <div className="divide-y divide-line">
                  {cat.lines.map((line) => (
                    <div key={line.key} className="px-3 py-2.5 text-sm">
                      <div className="flex justify-between gap-2 font-semibold">
                        <span>{line.quantity} × {line.productName}</span>
                        <span className="shrink-0">{money(line.lineTotal)}</span>
                      </div>
                      {line.additions.length > 0 && (
                        <div className="text-xs text-muted">+ {line.additions.map((a) => a.name).join(', ')}</div>
                      )}
                      {line.observation && <div className="text-xs text-muted">“{line.observation}”</div>}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Totales y descuento en tiempo real */}
          <div className="rounded-2xl bg-surface2 p-4 space-y-2">
            <div className="flex justify-between text-xs text-muted">
              <span>Subtotal</span><span>{money(pricing.subtotal)}</span>
            </div>
            {pricing.discountAmount > 0 && (
              <div className="flex justify-between text-xs text-danger font-semibold">
                <span>Descuento ({canDiscount ? discountValue : detail.discountPercent}%)</span>
                <span>−{money(pricing.discountAmount)}</span>
              </div>
            )}
            {canDiscount && (
              <div className="flex items-center gap-3 pt-1">
                <label htmlFor="checkout-discount" className="text-xs font-bold text-muted shrink-0">
                  Descuento %
                </label>
                <input
                  id="checkout-discount"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max="100"
                  step="0.5"
                  value={discountPercent}
                  onChange={(e) => setDiscountPercent(e.target.value)}
                  className="w-24 rounded-xl bg-surface border border-line px-3 py-2 text-sm"
                />
              </div>
            )}
            <div className="flex justify-between items-baseline pt-2 border-t border-line">
              <span className="text-sm font-extrabold">{canDiscount && discountValue > 0 ? 'Precio final con descuento' : 'Total'}</span>
              <span className="text-2xl font-extrabold">{money(finalTotal)}</span>
            </div>
          </div>

          {/* Cobro (solo ventas abiertas) */}
          {isOpen && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                {PAY_METHODS.map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => changePaymentType(m.value)}
                    className={`touch rounded-2xl text-xs font-bold border ${
                      paymentType === m.value ? 'bg-accent text-accentink border-accent' : 'bg-surface2 border-line'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {paymentType === 'CASH' && (
                <div className="space-y-2">
                  <label htmlFor="checkout-cash" className="block text-xs font-bold text-muted">
                    Efectivo recibido (valor recibido para devolver)
                  </label>
                  <input
                    id="checkout-cash"
                    type="text"
                    inputMode="numeric"
                    value={cashReceived}
                    onChange={(e) => setCashReceived(formatThousands(e.target.value))}
                    placeholder="0"
                    className="w-full rounded-2xl bg-surface2 border border-line px-4 py-3 text-lg font-bold"
                  />
                  <div className="flex gap-2 flex-wrap">
                    {[finalTotal, 20000, 50000, 100000].map((v, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setCashReceived(formatThousands(Math.round(v)))}
                        className="touch px-3 rounded-xl bg-surface2 border border-line text-xs font-semibold"
                      >
                        {idx === 0 ? 'Exacto' : money(v)}
                      </button>
                    ))}
                  </div>
                  <div className="rounded-2xl bg-accent/30 px-4 py-3 flex justify-between font-bold text-sm">
                    <span>Cambio / devuelta</span>
                    <span>{money(cashChange)}</span>
                  </div>
                </div>
              )}

              {paymentType === 'MIXED' && (
                <div className="space-y-2">
                  <p className="text-[11px] text-muted">
                    Al modificar Efectivo se autocompleta Transferencia con el faltante (respetando Datáfono). Puedes editar los tres valores.
                  </p>
                  {MIXED_FIELDS.map((f, idx) => (
                    <div key={f.method} className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-muted w-28 shrink-0">{idx + 1}. {f.label}</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        aria-label={`${f.label} en pago mixto`}
                        value={mixed[f.method]}
                        onChange={(e) => updateMixed(f.method, e.target.value)}
                        placeholder="0"
                        className="flex-1 rounded-xl bg-surface2 border border-line px-3 py-2.5 text-sm font-bold"
                      />
                    </div>
                  ))}
                  <div className={`rounded-2xl px-4 py-2.5 flex justify-between text-xs font-bold ${
                    mixedDiff === 0 ? 'bg-ok/10 text-ok' : 'bg-accent/30'
                  }`}>
                    <span>{mixedDiff === 0 ? 'Suma exacta' : mixedDiff < 0 ? 'Faltante' : 'Sobrante'}</span>
                    <span>{money(Math.abs(mixedDiff))}</span>
                  </div>
                </div>
              )}

              {(paymentType === 'TRANSFER' || paymentType === 'CARD') && (
                <div className="rounded-2xl bg-surface2 px-4 py-3 text-xs text-muted">
                  Total a pagar por {paymentType === 'TRANSFER' ? 'transferencia' : 'datáfono'}: <b className="text-ink">{money(finalTotal)}</b>
                </div>
              )}
            </div>
          )}

          {ticket && (
            <details className="rounded-2xl border border-line px-3 py-2 text-xs">
              <summary className="cursor-pointer font-semibold text-muted">Ver texto del ticket</summary>
              <pre className="mt-2 whitespace-pre-wrap font-mono text-[11px]">{ticket.text}</pre>
            </details>
          )}
        </div>

        <div className="p-4 border-t border-line flex flex-wrap gap-2">
          {ticket && showTicket && (
            <a
              href={ticket.whatsappUrl}
              target="_blank"
              rel="noreferrer"
              className="touch px-4 rounded-2xl bg-surface2 border border-line flex items-center gap-1.5 text-xs font-bold"
            >
              <Share2 size={15} /> Ticket / WhatsApp
            </a>
          )}
          {showOrderActions && can(role, 'sales:update') && isOpen && (
            <Link
              href={`/pos?sale=${detail.id}`}
              className="touch px-4 rounded-2xl bg-surface2 border border-line flex items-center gap-1.5 text-xs font-bold"
            >
              Editar comanda
            </Link>
          )}
          {showOrderActions && can(role, 'sales:void') && detail.status !== 'VOIDED' && (
            <button
              type="button"
              disabled={busy}
              onClick={voidSale}
              className="touch px-4 rounded-2xl bg-danger/10 text-danger flex items-center gap-1.5 text-xs font-bold ml-auto disabled:opacity-50"
            >
              <Trash2 size={15} /> Anular
            </button>
          )}
          {isOpen && (
            <button
              type="button"
              disabled={busy}
              onClick={submitPayment}
              className="touch px-6 rounded-2xl bg-accent text-accentink font-extrabold text-sm ml-auto disabled:opacity-50"
            >
              {busy ? 'Procesando...' : 'Cobrar'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
