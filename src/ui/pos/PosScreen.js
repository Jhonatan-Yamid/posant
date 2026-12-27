'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search, Plus, Minus, ChevronDown, ChevronRight, ShoppingBag,
  Wallet, X, Check, AlertTriangle, MessageSquare, Send, Share2,
} from 'lucide-react';
import { useApp } from '@/ui/layout/AppProvider';
import { can } from '@/config/permissions';

const ORDER_TYPES = [
  { value: 'DINE_IN', label: 'En mesa' },
  { value: 'TAKEAWAY', label: 'Para llevar' },
  { value: 'DELIVERY', label: 'Domicilio' },
];
const PAY_METHODS = [
  { value: 'CASH', label: 'Efectivo' },
  { value: 'TRANSFER', label: 'Transferencia' },
  { value: 'CARD', label: 'Datáfono' },
  { value: 'MIXED', label: 'Mixto' },
];

const money = (n) => `$${Number(n ?? 0).toLocaleString('es-CO')}`;
const lineTotal = (item) =>
  (Number(item.unitPrice ?? 0) + (item.additions ?? []).reduce((s, a) => s + Number(a.price ?? 0), 0)) *
  Number(item.quantity ?? 0);

export default function PosScreen() {
  const { role, capabilities, games = [], branches = [], branchId, tenant } = useApp();
  const [products, setProducts] = useState([]);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [items, setItems] = useState([]);
  const [composer, setComposer] = useState(null); // { product, quantity, additions, observation, addQuery }
  const [collapsedCats, setCollapsedCats] = useState({});
  const [openProducts, setOpenProducts] = useState({});
  const [closeForm, setCloseForm] = useState({
    gameId: '',
    table: '',
    orderType: 'DINE_IN',
    deliveryAddress: '',
    generalObservation: '',
    discountPercent: 0,
  });
  const [saving, setSaving] = useState(false);
  const [editingSaleId, setEditingSaleId] = useState(null);
  const [lastSale, setLastSale] = useState(null);
  const [payOpen, setPayOpen] = useState(false);
  const [pay, setPay] = useState({ paymentType: 'CASH', cashReceived: '', mixedCash: '', mixedCard: '', mixedTrans: '' });
  const [notice, setNotice] = useState(null);
  const searchRef = useRef(null);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      fetch('/api/catalog/search')
      .then((r) => r.json())
      .then((d) => setProducts(d.items ?? []))
      .catch(() => {});
    try {
      const saved = JSON.parse(localStorage.getItem('posant:lastClose') || '{}');
      setCloseForm((f) => ({ ...f, table: saved.table ?? '', orderType: saved.orderType ?? 'DINE_IN', gameId: saved.gameId ?? '' }));
    } catch {}

    const saleId = new URLSearchParams(window.location.search).get('sale');
    if (saleId) {
      setEditingSaleId(Number(saleId));
      fetch(`/api/sales/${saleId}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!d?.item) return;
          const s = d.item;
          setCloseForm({
            gameId: s.gameId ? String(s.gameId) : '',
            table: s.table ?? '',
            orderType: s.orderType,
            deliveryAddress: s.deliveryAddress ?? '',
            generalObservation: s.generalObservation ?? '',
            discountPercent: s.discountPercent ?? 0,
          });
          setItems(
            s.products.map((sp) => ({
              key: sp.id,
              productId: sp.productId,
              product: sp.product,
              category: sp.product?.category ?? 'Desconocida',
              quantity: sp.quantity,
              unitPrice: sp.unitPrice,
              additions: sp.additions.map((a) => ({ additionId: a.additionId, name: a.name, price: a.price })),
              observation: sp.observation ?? '',
            }))
          );
        })
        .catch(() => {});
    }
    });
    return () => { active = false; };
  }, []);

  const categories = useMemo(
    () => [...new Set(products.map((p) => p.category).filter(Boolean))].sort(),
    [products]
  );

  const matches = useMemo(() => {
    const term = q.trim().toLowerCase();
    return products.filter((p) => {
      if (category && p.category !== category) return false;
      if (!term) return true;
      return (
        p.name.toLowerCase().includes(term) ||
        (p.barcode ?? '').toLowerCase().includes(term) ||
        p.category.toLowerCase().includes(term)
      );
    });
  }, [products, q, category]);

  const grouped = useMemo(() => {
    const map = new Map();
    for (const item of items) {
      const cat = item.product?.category ?? 'Desconocida';
      const list = map.get(cat) ?? [];
      list.push(item);
      map.set(cat, list);
    }
    return [...map.entries()];
  }, [items]);

  const subtotal = items.reduce((s, i) => s + lineTotal(i), 0);
  const discount = (subtotal * Number(closeForm.discountPercent || 0)) / 100;
  const total = subtotal - discount;

  const startComposer = (product) => {
    setComposer({ product, quantity: 1, additions: [], observation: '', addQuery: '' });
    setQ('');
  };

  const addToOrder = () => {
    if (!composer) return;
    const signature = JSON.stringify({
      productId: composer.product.id,
      observation: composer.observation,
      additions: composer.additions.map((a) => [a.additionId, a.name, a.price]).sort(),
    });
    setItems((prev) => {
      const idx = prev.findIndex((i) => i.signature === signature);
      if (idx >= 0) {
        return prev.map((i, n) => (n === idx ? { ...i, quantity: i.quantity + composer.quantity } : i));
      }
      return [
        ...prev,
        {
          key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          signature,
          productId: composer.product.id,
          product: composer.product,
          category: composer.product.category,
          quantity: composer.quantity,
          unitPrice: composer.product.price,
          additions: composer.additions,
          observation: composer.observation,
        },
      ];
    });
    setCollapsedCats((c) => ({ ...c, [composer.product.category]: false }));
    setComposer(null);
    searchRef.current?.focus();
  };

  const changeQty = (key, delta) =>
    setItems((prev) =>
      prev
        .map((i) => (i.key === key ? { ...i, quantity: Math.round((i.quantity + delta) * 1000) / 1000 } : i))
        .filter((i) => i.quantity > 0)
    );

  const saveOrder = async () => {
    if (!items.length) return;
    setSaving(true);
    setNotice(null);
    try {
      const body = {
        items: items.map((i) => ({
          productId: i.productId,
          quantity: i.quantity,
          unitPrice: i.unitPrice,
          observation: i.observation || null,
          additions: i.additions.map((a) => ({ additionId: a.additionId ?? null, name: a.name, price: a.price })),
        })),
        table: capabilities.usesTables ? closeForm.table : '',
        gameId: capabilities.usesGames && closeForm.gameId ? Number(closeForm.gameId) : null,
        orderType: closeForm.orderType,
        deliveryAddress: closeForm.orderType === 'DELIVERY' ? closeForm.deliveryAddress : null,
        generalObservation: closeForm.generalObservation || null,
        discountPercent: can(role, 'sales:discount') ? Number(closeForm.discountPercent || 0) : 0,
      };
      const res = await fetch(editingSaleId ? `/api/sales/${editingSaleId}` : '/api/sales', {
        method: editingSaleId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message ?? 'No se pudo guardar la comanda');
      localStorage.setItem(
        'posant:lastClose',
        JSON.stringify({ table: closeForm.table, orderType: closeForm.orderType, gameId: closeForm.gameId })
      );
      const savedSale = data.sale ?? data.item;
      setLastSale(savedSale);
      setEditingSaleId(null);
      setItems([]);
      setCloseForm((f) => ({ ...f, generalObservation: '', deliveryAddress: '', discountPercent: 0 }));
      setPay((p) => ({ ...p, cashReceived: String(Math.ceil(savedSale.totalAmount / 1000) * 1000 || '') }));
      setNotice({
        type: data.warnings?.length ? 'warn' : 'ok',
        text: data.warnings?.length ? data.warnings.join(' · ') : `Comanda #${savedSale.id} guardada`,
      });
      window.history.replaceState({}, '', '/pos');
      setPayOpen(true);
    } catch (e) {
      setNotice({ type: 'error', text: e.message });
    } finally {
      setSaving(false);
    }
  };

  const submitPayment = async () => {
    if (!lastSale) return;
    setSaving(true);
    try {
      const body = { paymentType: pay.paymentType };
      if (pay.paymentType === 'CASH') body.cashReceived = Number(pay.cashReceived || 0);
      if (pay.paymentType === 'MIXED') {
        body.payments = [
          { method: 'CASH', amount: Number(pay.mixedCash || 0) },
          { method: 'CARD', amount: Number(pay.mixedCard || 0) },
          { method: 'TRANSFER', amount: Number(pay.mixedTrans || 0) },
        ].filter((p) => p.amount > 0);
      }
      const res = await fetch(`/api/sales/${lastSale.id}/pay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message ?? 'No se pudo cobrar');
      setLastSale(data.item);
      setNotice({ type: 'ok', text: `Cobrada #${data.item.id} · Cambio ${money(data.item.changeAmount)}` });
    } catch (e) {
      setNotice({ type: 'error', text: e.message });
    } finally {
      setSaving(false);
    }
  };

  const cashChange =
    pay.paymentType === 'CASH' ? Math.max(0, Number(pay.cashReceived || 0) - Number(lastSale?.totalAmount ?? 0)) : 0;

  return (
    <div className="space-y-4">
      {notice && (
        <div
          className={`rounded-2xl px-4 py-3 text-sm flex items-start gap-2 border ${
            notice.type === 'error'
              ? 'bg-danger/10 border-danger/30 text-danger'
              : notice.type === 'warn'
              ? 'bg-accent/40 border-line text-ink'
              : 'bg-ok/10 border-ok/30 text-ok'
          }`}
        >
          {notice.type !== 'ok' && <AlertTriangle size={17} className="shrink-0 mt-0.5" />}
          <span className="flex-1">{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Cerrar"><X size={16} /></button>
        </div>
      )}

      {/* Search-first pill + instant matches (no product grid) */}
      <div className="space-y-3">
        <div className="pill flex items-center gap-2 px-4 shadow-sm">
          <Search size={19} className="text-muted shrink-0" />
          <input
            ref={searchRef}
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && matches.length === 1) startComposer(matches[0]);
            }}
            placeholder="Buscar producto o escanear código..."
            className="bg-transparent outline-none py-3.5 w-full text-base font-medium"
          />
          {q && (
            <button type="button" onClick={() => setQ('')} className="touch rounded-xl text-muted" aria-label="Limpiar">
              <X size={17} />
            </button>
          )}
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1 -mx-3 px-3">
          <button
            type="button"
            onClick={() => setCategory('')}
            className={`touch shrink-0 px-4 rounded-2xl text-xs font-bold border ${
              !category ? 'bg-accent text-accentink border-accent' : 'bg-surface border-line'
            }`}
          >
            Todas
          </button>
          {categories.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory((cur) => (cur === c ? '' : c))}
              className={`touch shrink-0 px-4 rounded-2xl text-xs font-bold border ${
                category === c ? 'bg-accent text-accentink border-accent' : 'bg-surface border-line'
              }`}
            >
              {c}
            </button>
          ))}
        </div>

        {(q || category) && (
          <div className="card divide-y divide-line overflow-hidden">
            {matches.length === 0 ? (
              <p className="p-5 text-sm text-muted text-center">Sin coincidencias</p>
            ) : (
              matches.slice(0, 12).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => startComposer(p)}
                  className="w-full touch flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-surface2"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-sm truncate">{p.name}</div>
                    <div className="text-[11px] text-muted">
                      {p.category} · {p.ingredients?.length ? 'Receta' : `Stock ${p.stock}`}
                      {p.barcode ? ` · ${p.barcode}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-bold text-sm">{money(p.price)}</span>
                    <span className="w-9 h-9 rounded-xl bg-accent text-accentink flex items-center justify-center">
                      <Plus size={18} />
                    </span>
                  </div>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      {/* Vertical order tree: Categoría -> Producto -> Detalle */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <h2 className="font-extrabold text-base flex items-center gap-2">
            <ShoppingBag size={18} /> Comanda {items.length > 0 && <span className="text-xs text-muted">({items.length})</span>}
          </h2>
          {items.length > 0 && (
            <button type="button" onClick={() => setItems([])} className="text-xs text-danger font-semibold">
              Vaciar
            </button>
          )}
        </div>

        {grouped.map(([cat, catItems]) => {
          const catClosed = !!collapsedCats[cat];
          const catTotal = catItems.reduce((s, i) => s + lineTotal(i), 0);
          return (
            <div key={cat} className="card overflow-hidden">
              <button
                type="button"
                onClick={() => setCollapsedCats((c) => ({ ...c, [cat]: !c[cat] }))}
                className="w-full touch flex items-center justify-between px-4 py-3.5 text-left"
              >
                <div className="flex items-center gap-2 font-bold text-sm">
                  {catClosed ? <ChevronRight size={17} /> : <ChevronDown size={17} />}
                  {cat}
                </div>
                <span className="text-sm font-bold">{money(catTotal)}</span>
              </button>
              {!catClosed && (
                <div className="border-t border-line divide-y divide-line">
                  {catItems.map((item) => {
                    const expanded = !!openProducts[item.key];
                    return (
                      <div key={item.key} className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setOpenProducts((o) => ({ ...o, [item.key]: !o[item.key] }))}
                            className="touch rounded-xl flex items-center justify-center text-muted"
                            aria-label="Ver detalle"
                          >
                            {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                          </button>
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold text-sm truncate">{item.product?.name}</div>
                            <div className="text-[11px] text-muted">
                              {item.additions.map((a) => `+ ${a.name}`).join(', ')}
                              {item.observation ? ` · “${item.observation}”` : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => changeQty(item.key, -1)}
                              className="touch rounded-xl bg-surface2 flex items-center justify-center"
                              aria-label="Restar"
                            >
                              <Minus size={16} />
                            </button>
                            <span className="w-7 text-center font-bold text-sm">{item.quantity}</span>
                            <button
                              type="button"
                              onClick={() => changeQty(item.key, 1)}
                              className="touch rounded-xl bg-accent text-accentink flex items-center justify-center"
                              aria-label="Sumar"
                            >
                              <Plus size={16} />
                            </button>
                          </div>
                          <span className="w-20 text-right font-bold text-sm shrink-0">{money(lineTotal(item))}</span>
                        </div>

                        {expanded && (
                          <div className="mt-3 ml-8 space-y-2 rounded-2xl bg-surface2 p-3">
                            {capabilities.usesModifiers && (
                              <>
                                <div className="text-xs font-bold text-muted">Adiciones</div>
                                <div className="flex flex-wrap gap-1.5">
                                  {products
                                    .filter((p) => p.id !== item.productId)
                                    .slice(0, 12)
                                    .map((p) => (
                                      <button
                                        key={p.id}
                                        type="button"
                                        onClick={() =>
                                          setItems((prev) =>
                                            prev.map((x) =>
                                              x.key === item.key
                                                ? { ...x, additions: [...x.additions, { additionId: p.id, name: p.name, price: p.price }] }
                                                : x
                                            )
                                          )
                                        }
                                        className="touch px-3 rounded-xl bg-surface border border-line text-xs font-medium"
                                      >
                                        + {p.name}
                                      </button>
                                    ))}
                                </div>
                                {item.additions.length > 0 && (
                                  <div className="flex flex-wrap gap-1.5">
                                    {item.additions.map((a, idx) => (
                                      <button
                                        key={idx}
                                        type="button"
                                        onClick={() =>
                                          setItems((prev) =>
                                            prev.map((x) =>
                                              x.key === item.key
                                                ? { ...x, additions: x.additions.filter((_, n) => n !== idx) }
                                                : x
                                            )
                                          )
                                        }
                                        className="px-2 py-1 rounded-lg bg-danger/10 text-danger text-[11px]"
                                      >
                                        {a.name} ✕
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </>
                            )}
                            {capabilities.usesKitchenNotes && (
                              <input
                                value={item.observation ?? ''}
                                onChange={(e) =>
                                  setItems((prev) =>
                                    prev.map((x) => (x.key === item.key ? { ...x, observation: e.target.value } : x))
                                  )
                                }
                                placeholder="Observación del producto..."
                                className="w-full rounded-xl bg-surface border border-line px-3 py-2.5 text-xs"
                              />
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Cierre de comanda (en orden, al final del scroll) */}
      <div className="card p-4 space-y-3">
        <h3 className="font-extrabold text-sm">Cierre de comanda</h3>

        {capabilities.usesGames && games.length > 0 && (
          <div>
            <label className="block text-xs font-semibold text-muted mb-1">Juego de mesa</label>
            <select
              value={closeForm.gameId}
              onChange={(e) => setCloseForm((f) => ({ ...f, gameId: e.target.value }))}
              className="w-full rounded-2xl bg-surface2 border border-line px-4 py-3 text-sm"
            >
              <option value="">Sin juego</option>
              {games.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          </div>
        )}

        {capabilities.usesTables && (
          <div>
            <label className="block text-xs font-semibold text-muted mb-1">Número de mesa</label>
            <input
              value={closeForm.table}
              onChange={(e) => setCloseForm((f) => ({ ...f, table: e.target.value }))}
              placeholder="Ej. 4"
              className="w-full rounded-2xl bg-surface2 border border-line px-4 py-3 text-sm"
            />
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-muted mb-1">Tipo de pedido</label>
          <div className="grid grid-cols-3 gap-2">
            {ORDER_TYPES.map((t) => (
              <button
                key={t.value}
                type="button"
                onClick={() => setCloseForm((f) => ({ ...f, orderType: t.value }))}
                className={`touch rounded-2xl text-xs font-bold border ${
                  closeForm.orderType === t.value ? 'bg-accent text-accentink border-accent' : 'bg-surface2 border-line'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {capabilities.usesDeliveryAddress && closeForm.orderType === 'DELIVERY' && (
          <input
            value={closeForm.deliveryAddress}
            onChange={(e) => setCloseForm((f) => ({ ...f, deliveryAddress: e.target.value }))}
            placeholder="Dirección de domicilio"
            className="w-full rounded-2xl bg-surface2 border border-line px-4 py-3 text-sm"
          />
        )}

        {capabilities.usesKitchenNotes && (
          <textarea
            value={closeForm.generalObservation}
            onChange={(e) => setCloseForm((f) => ({ ...f, generalObservation: e.target.value }))}
            placeholder="Observaciones generales"
            rows={2}
            className="w-full rounded-2xl bg-surface2 border border-line px-4 py-3 text-sm"
          />
        )}

        {can(role, 'sales:discount') && (
          <div className="flex items-center gap-3">
            <label className="text-xs font-semibold text-muted">Descuento %</label>
            <input
              type="number"
              min="0"
              max="100"
              value={closeForm.discountPercent}
              onChange={(e) => setCloseForm((f) => ({ ...f, discountPercent: e.target.value }))}
              className="w-24 rounded-xl bg-surface2 border border-line px-3 py-2 text-sm"
            />
          </div>
        )}

        <div className="flex items-center justify-between pt-2 border-t border-line">
          <div>
            <div className="text-xs text-muted">Total comanda</div>
            <div className="text-2xl font-extrabold">{money(total)}</div>
          </div>
          <button
            type="button"
            disabled={saving || items.length === 0}
            onClick={saveOrder}
            className="touch px-6 rounded-2xl bg-accent text-accentink font-extrabold flex items-center gap-2 disabled:opacity-40"
          >
            <Send size={17} /> {saving ? 'Guardando...' : 'Guardar'}
          </button>
        </div>
        {branches.length > 1 && (
          <div className="text-[11px] text-muted">Sucursal activa: #{branchId}</div>
        )}
      </div>

      {/* Composer inmediato al seleccionar producto */}
      {composer && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-end md:items-center justify-center p-0 md:p-4">
          <div className="bg-surface border border-line w-full md:max-w-md max-h-[92dvh] rounded-t-3xl md:rounded-3xl flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-line">
              <div>
                <div className="font-extrabold">{composer.product.name}</div>
                <div className="text-xs text-muted">{money(composer.product.price)} · {composer.product.category}</div>
              </div>
              <button type="button" onClick={() => setComposer(null)} className="touch rounded-xl" aria-label="Cerrar">
                <X size={20} />
              </button>
            </div>
            <div className="p-5 space-y-4 overflow-y-auto flex-1">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold">Cantidad</span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setComposer((c) => ({ ...c, quantity: Math.max(1, c.quantity - 1) }))}
                    className="touch rounded-2xl bg-surface2 flex items-center justify-center"
                    aria-label="Restar"
                  >
                    <Minus size={18} />
                  </button>
                  <span className="text-xl font-extrabold w-8 text-center">{composer.quantity}</span>
                  <button
                    type="button"
                    onClick={() => setComposer((c) => ({ ...c, quantity: c.quantity + 1 }))}
                    className="touch rounded-2xl bg-accent text-accentink flex items-center justify-center"
                    aria-label="Sumar"
                  >
                    <Plus size={18} />
                  </button>
                </div>
              </div>

              {capabilities.usesModifiers && (
                <div className="space-y-2">
                  <label className="text-xs font-bold text-muted">Adiciones</label>
                  <div className="pill flex items-center gap-2 px-3">
                    <Search size={15} className="text-muted" />
                    <input
                      value={composer.addQuery}
                      onChange={(e) => setComposer((c) => ({ ...c, addQuery: e.target.value }))}
                      placeholder="Buscar adición..."
                      className="bg-transparent outline-none py-2.5 w-full text-sm"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
                    {products
                      .filter(
                        (p) =>
                          p.id !== composer.product.id &&
                          (!composer.addQuery || p.name.toLowerCase().includes(composer.addQuery.toLowerCase()))
                      )
                      .slice(0, 20)
                      .map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() =>
                            setComposer((c) => ({
                              ...c,
                              additions: [...c.additions, { additionId: p.id, name: p.name, price: p.price }],
                              addQuery: '',
                            }))
                          }
                          className="touch px-3 rounded-xl bg-surface2 border border-line text-xs font-medium"
                        >
                          + {p.name} <span className="text-muted">{money(p.price)}</span>
                        </button>
                      ))}
                  </div>
                  {composer.additions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {composer.additions.map((a, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() =>
                            setComposer((c) => ({ ...c, additions: c.additions.filter((_, n) => n !== idx) }))
                          }
                          className="px-2.5 py-1.5 rounded-xl bg-accent/40 text-xs font-semibold"
                        >
                          {a.name} ✕
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {capabilities.usesKitchenNotes && (
                <div>
                  <label className="text-xs font-bold text-muted flex items-center gap-1 mb-1">
                    <MessageSquare size={13} /> Observación del producto
                  </label>
                  <input
                    value={composer.observation}
                    onChange={(e) => setComposer((c) => ({ ...c, observation: e.target.value }))}
                    placeholder="Ej. sin cebolla, bien cocida..."
                    className="w-full rounded-2xl bg-surface2 border border-line px-4 py-3 text-sm"
                  />
                </div>
              )}
            </div>
            <div className="p-4 border-t border-line flex gap-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <button type="button" onClick={() => setComposer(null)} className="touch flex-1 rounded-2xl bg-surface2 font-semibold">
                Cancelar
              </button>
              <button
                type="button"
                onClick={addToOrder}
                className="touch flex-1 rounded-2xl bg-accent text-accentink font-extrabold flex items-center justify-center gap-2"
              >
                <Check size={18} /> Anexar · {money(
                  (composer.product.price + composer.additions.reduce((s, a) => s + a.price, 0)) * composer.quantity
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cobro (flujo dedicado tras Guardar) */}
      {payOpen && lastSale && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-end md:items-center justify-center p-0 md:p-4">
          <div className="bg-surface border border-line w-full md:max-w-md rounded-t-3xl md:rounded-3xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-line">
              <h2 className="font-extrabold flex items-center gap-2"><Wallet size={18} /> Cobro #{lastSale.id}</h2>
              <button type="button" onClick={() => setPayOpen(false)} className="touch rounded-xl" aria-label="Cerrar">
                <X size={20} />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="text-center rounded-2xl bg-surface2 p-4">
                <div className="text-xs text-muted">Total a cobrar</div>
                <div className="text-3xl font-extrabold">{money(lastSale.totalAmount)}</div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {PAY_METHODS.map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => setPay((p) => ({ ...p, paymentType: m.value }))}
                    className={`touch rounded-2xl text-xs font-bold border ${
                      pay.paymentType === m.value ? 'bg-accent text-accentink border-accent' : 'bg-surface2 border-line'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {pay.paymentType === 'CASH' && (
                <div className="space-y-2">
                  <label className="text-xs font-bold text-muted">Efectivo recibido</label>
                  <input
                    type="number"
                    value={pay.cashReceived}
                    onChange={(e) => setPay((p) => ({ ...p, cashReceived: e.target.value }))}
                    className="w-full rounded-2xl bg-surface2 border border-line px-4 py-3 text-lg font-bold"
                  />
                  <div className="flex gap-2 flex-wrap">
                    {[lastSale.totalAmount, 20000, 50000, 100000].map((v, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setPay((p) => ({ ...p, cashReceived: String(v) }))}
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

              {pay.paymentType === 'MIXED' && (
                <div className="space-y-2">
                  {[
                    ['mixedCash', 'Efectivo'],
                    ['mixedCard', 'Datáfono'],
                    ['mixedTrans', 'Transferencia'],
                  ].map(([key, label]) => (
                    <div key={key} className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-muted w-28">{label}</span>
                      <input
                        type="number"
                        value={pay[key]}
                        onChange={(e) => setPay((p) => ({ ...p, [key]: e.target.value }))}
                        className="flex-1 rounded-xl bg-surface2 border border-line px-3 py-2 text-sm"
                      />
                    </div>
                  ))}
                </div>
              )}

              <div className="flex gap-2">
                <button type="button" onClick={() => setPayOpen(false)} className="touch flex-1 rounded-2xl bg-surface2 font-semibold">
                  Cerrar
                </button>
                {can(role, 'sales:print') && (
                  <button
                    type="button"
                    onClick={async () => {
                      const r = await fetch(`/api/sales/${lastSale.id}/ticket`);
                      const d = await r.json();
                      window.open(d.whatsappUrl, '_blank');
                    }}
                    className="touch rounded-2xl bg-surface2 border border-line px-4 flex items-center gap-1 text-sm font-semibold"
                  >
                    <Share2 size={16} /> Ticket
                  </button>
                )}
                <button
                  type="button"
                  disabled={saving || (lastSale.status === 'PAID')}
                  onClick={submitPayment}
                  className="touch flex-1 rounded-2xl bg-accent text-accentink font-extrabold disabled:opacity-50"
                >
                  {lastSale.status === 'PAID' ? 'Cobrada ✓' : saving ? 'Cobrando...' : 'Cobrar'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
