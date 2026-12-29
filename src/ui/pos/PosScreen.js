'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search, Plus, Minus, ChevronDown, ChevronRight, Copy,
  Wallet, X, AlertTriangle, Send, Share2,
} from 'lucide-react';
import { useApp } from '@/ui/layout/AppProvider';
import { can } from '@/config/permissions';
import { ORDER_TYPES as ORDER_TYPE_VALUES } from '@/core/sales/order-types';

const ORDER_TYPES = [
  { value: ORDER_TYPE_VALUES[0], label: 'En mesa' },
  { value: ORDER_TYPE_VALUES[1], label: 'Para llevar' },
  { value: ORDER_TYPE_VALUES[2], label: 'Domicilio' },
  { value: ORDER_TYPE_VALUES[3], label: 'Mixto' },
];
const PAY_METHODS = [
  { value: 'CASH', label: 'Efectivo' },
  { value: 'TRANSFER', label: 'Transferencia' },
  { value: 'CARD', label: 'Datáfono' },
  { value: 'MIXED', label: 'Mixto' },
];
const MAX_UNITS_PER_ADD = 100;

const money = (n) => `$${Number(n ?? 0).toLocaleString('es-CO')}`;
const lineTotal = (item) =>
  (Number(item.unitPrice ?? 0) + (item.additions ?? []).reduce((s, a) => s + Number(a.price ?? 0), 0)) *
  Number(item.quantity ?? 1);
const matchesTerm = (product, term) => {
  const t = term.trim().toLowerCase();
  if (!t) return false;
  return (
    product.name.toLowerCase().includes(t) ||
    (product.barcode ?? '').toLowerCase().includes(t) ||
    (product.category ?? '').toLowerCase().includes(t)
  );
};
const newUnitKey = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const newUnit = (product, quantity = 1) => ({
  key: newUnitKey(),
  productId: product.id,
  product,
  category: product.category ?? 'Desconocida',
  quantity,
  unitPrice: product.price,
  additions: [],
  observation: '',
});

export default function PosScreen() {
  const { role, capabilities, games = [], branches = [], branchId } = useApp();
  const [cashSession, setCashSession] = useState(undefined);
  const [openingCash, setOpeningCash] = useState('');
  const [opening, setOpening] = useState(false);
  const [cashError, setCashError] = useState('');
  const [products, setProducts] = useState([]);
  const [q, setQ] = useState('');
  const [addQty, setAddQty] = useState('1');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [activeCategory, setActiveCategory] = useState('');
  const [expandedCategories, setExpandedCategories] = useState({});
  const [expandedProducts, setExpandedProducts] = useState({});
  const [expandedUnits, setExpandedUnits] = useState({});
  const [items, setItems] = useState([]);
  const [productQtyDrafts, setProductQtyDrafts] = useState({});
  const [additionQueries, setAdditionQueries] = useState({});
  const [additionOpen, setAdditionOpen] = useState({});
  const [additionIndex, setAdditionIndex] = useState({});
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
  const addQtyRef = useRef(null);
  const additionRefs = useRef({});

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      fetch('/api/cash-sessions')
        .then((r) => (r.ok ? r.json() : { item: null }))
        .then((d) => setCashSession(d.item ?? null))
        .catch(() => setCashSession(null));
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
            const units = [];
            for (const sp of s.products) {
              const additions = (sp.additions ?? []).map((a) => ({ additionId: a.additionId, name: a.name, price: a.price }));
              const observation = sp.observation ?? '';
              const qty = Math.max(1, Math.round(Number(sp.quantity) || 1));
              const count = Math.min(qty, MAX_UNITS_PER_ADD);
              for (let i = 0; i < count; i++) {
                units.push({
                  key: newUnitKey(),
                  productId: sp.productId,
                  product: sp.product,
                  category: sp.product?.category ?? 'Desconocida',
                  quantity: i === count - 1 ? qty - (count - 1) : 1,
                  unitPrice: sp.unitPrice,
                  additions: i === 0 ? additions : additions.map((a) => ({ ...a })),
                  observation: i === 0 ? observation : '',
                });
              }
            }
            setItems(units);
          })
          .catch(() => {});
      }
    });
    return () => { active = false; };
  }, []);

  // Catálogo principal (sin adiciones) para el combobox; los chips salen solo de lo agregado.
  const catalogProducts = useMemo(() => products.filter((p) => !p.isAddition), [products]);
  const additions = useMemo(() => products.filter((p) => p.isAddition), [products]);

  const matches = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return [];
    const exactBarcode = catalogProducts.filter((p) => (p.barcode ?? '').toLowerCase() === term);
    if (exactBarcode.length) return exactBarcode.slice(0, 10);
    return catalogProducts.filter((p) => matchesTerm(p, term)).slice(0, 10);
  }, [catalogProducts, q]);
  const showDropdown = dropdownOpen && q.trim().length > 0;

  // Única fuente de la comanda: solo categorías y productos con unidades agregadas.
  const groupedCategories = useMemo(() => {
    const byCat = new Map();
    for (const item of items) {
      const cat = item.category ?? 'Desconocida';
      if (!byCat.has(cat)) byCat.set(cat, new Map());
      const byProduct = byCat.get(cat);
      if (!byProduct.has(item.productId)) {
        byProduct.set(item.productId, { productId: item.productId, product: item.product, lines: [] });
      }
      byProduct.get(item.productId).lines.push(item);
    }
    return [...byCat.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([category, byProduct]) => ({
        category,
        products: [...byProduct.values()],
        count: [...byProduct.values()].reduce((s, g) => s + g.lines.length, 0),
        total: [...byProduct.values()].reduce((s, g) => s + g.lines.reduce((a, i) => a + lineTotal(i), 0), 0),
      }));
  }, [items]);

  const effectiveActiveCategory = groupedCategories.some((g) => g.category === activeCategory) ? activeCategory : '';
  const visibleGroups = useMemo(
    () => (effectiveActiveCategory ? groupedCategories.filter((g) => g.category === effectiveActiveCategory) : groupedCategories),
    [groupedCategories, effectiveActiveCategory]
  );

  const unitCount = items.length;
  const subtotal = items.reduce((s, i) => s + lineTotal(i), 0);
  const discount = (subtotal * Number(closeForm.discountPercent || 0)) / 100;
  const total = subtotal - discount;

  const pendingQty = () => {
    const n = Math.round(Number(addQty));
    return Number.isFinite(n) && n >= 1 ? Math.min(n, MAX_UNITS_PER_ADD) : 1;
  };

  const addUnits = (product, count = pendingQty()) => {
    if (!product) return;
    const n = Math.max(1, Math.min(Math.round(Number(count) || 1), MAX_UNITS_PER_ADD));
    const cat = product.category ?? 'Desconocida';
    setItems((prev) => [...prev, ...Array.from({ length: n }, () => newUnit(product))]);
    setProductQtyDrafts({});
    if (activeCategory && activeCategory !== cat) setActiveCategory(cat);
    setExpandedCategories((c) => ({ ...c, [cat]: true }));
  };

  const removeUnit = (key) => {
    setItems((prev) => prev.filter((i) => i.key !== key));
    setProductQtyDrafts({});
  };

  const decrementProduct = (productId) => {
    setItems((prev) => {
      const idx = prev.map((i) => i.productId).lastIndexOf(productId);
      return idx < 0 ? prev : prev.filter((_, n) => n !== idx);
    });
    setProductQtyDrafts({});
  };

  const setProductQuantity = (productId, raw, product) => {
    const parsed = Number(raw);
    const current = items.filter((i) => i.productId === productId);
    if (raw === '' || !Number.isFinite(parsed)) {
      setProductQtyDrafts((d) => ({ ...d, [productId]: undefined }));
      return;
    }
    const target = Math.max(0, Math.min(Math.round(parsed), MAX_UNITS_PER_ADD));
    const base = product ?? current[0]?.product;
    const cat = current[0]?.category ?? base?.category ?? 'Desconocida';
    if (target !== current.length && target > current.length && base) {
      if (activeCategory && activeCategory !== cat) setActiveCategory(cat);
      setExpandedCategories((c) => ({ ...c, [cat]: true }));
    }
    setItems((prev) => {
      const lines = prev.filter((i) => i.productId === productId);
      if (target === lines.length) return prev;
      if (target < lines.length) {
        const keep = new Set(lines.slice(0, target).map((u) => u.key));
        return prev.filter((i) => i.productId !== productId || keep.has(i.key));
      }
      if (!base) return prev;
      return [...prev, ...Array.from({ length: target - lines.length }, () => newUnit(base))];
    });
    setProductQtyDrafts((d) => ({ ...d, [productId]: String(target) }));
  };

  const duplicateUnit = (item) => {
    setItems((prev) => [
      ...prev,
      {
        ...item,
        key: newUnitKey(),
        additions: item.additions.map((a) => ({ ...a })),
      },
    ]);
    setProductQtyDrafts({});
  };

  const selectCategoryChip = (cat) => {
    setActiveCategory(cat);
    setExpandedCategories(cat ? { [cat]: true } : {});
  };

  const selectSearchMatch = (product) => {
    addUnits(product);
    setQ('');
    setAddQty('1');
    setDropdownOpen(false);
    setActiveIndex(-1);
    searchRef.current?.focus();
  };

  const onSearchKeyDown = (e) => {
    if (e.key === 'ArrowDown' && matches.length) {
      e.preventDefault();
      setDropdownOpen(true);
      setActiveIndex((i) => (i + 1) % matches.length);
      return;
    }
    if (e.key === 'ArrowUp' && matches.length) {
      e.preventDefault();
      setDropdownOpen(true);
      setActiveIndex((i) => (i <= 0 ? matches.length - 1 : i - 1));
      return;
    }
    if (e.key === 'Escape') {
      setDropdownOpen(false);
      setActiveIndex(-1);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const exactBarcode = q.trim() && catalogProducts.find((p) => (p.barcode ?? '').toLowerCase() === q.trim().toLowerCase());
      const target = exactBarcode ?? (activeIndex >= 0 ? matches[activeIndex] : matches.length === 1 ? matches[0] : null);
      if (target) selectSearchMatch(target);
    }
  };

  const onAddQtyKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const n = String(pendingQty());
      setAddQty(n);
      e.currentTarget.select();
      const term = q.trim().toLowerCase();
      if (term) {
        const exactBarcode = catalogProducts.find((p) => (p.barcode ?? '').toLowerCase() === term);
        const target = exactBarcode ?? (matches.length === 1 ? matches[0] : null);
        if (target) selectSearchMatch(target);
      } else {
        searchRef.current?.focus();
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setAddQty('1');
      e.currentTarget.blur();
    }
  };

  const additionMatches = (itemKey) => {
    const term = additionQueries[itemKey] ?? '';
    if (!term.trim()) return [];
    return additions.filter((p) => matchesTerm(p, term)).slice(0, 8);
  };

  const selectAddition = (itemKey, product, inputEl) => {
    setItems((prev) =>
      prev.map((x) =>
        x.key === itemKey
          ? { ...x, additions: [...x.additions, { additionId: product.id, name: product.name, price: product.price }] }
          : x
      )
    );
    setAdditionQueries((s) => ({ ...s, [itemKey]: '' }));
    setAdditionOpen((s) => ({ ...s, [itemKey]: false }));
    setAdditionIndex((s) => ({ ...s, [itemKey]: -1 }));
    (inputEl ?? additionRefs.current[itemKey])?.focus();
  };

  const onAdditionKeyDown = (e, itemKey, inputEl) => {
    const options = additionMatches(itemKey);
    const active = additionIndex[itemKey] ?? -1;
    if (e.key === 'ArrowDown' && options.length) {
      e.preventDefault();
      setAdditionOpen((s) => ({ ...s, [itemKey]: true }));
      setAdditionIndex((s) => ({ ...s, [itemKey]: (active + 1) % options.length }));
      return;
    }
    if (e.key === 'ArrowUp' && options.length) {
      e.preventDefault();
      setAdditionIndex((s) => ({ ...s, [itemKey]: active <= 0 ? options.length - 1 : active - 1 }));
      return;
    }
    if (e.key === 'Escape') {
      setAdditionOpen((s) => ({ ...s, [itemKey]: false }));
      setAdditionIndex((s) => ({ ...s, [itemKey]: -1 }));
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const target = active >= 0 ? options[active] : options.length === 1 ? options[0] : null;
      if (target) selectAddition(itemKey, target, inputEl);
    }
  };

  const renderUnitDetail = (item) => {
    if (!expandedUnits[item.key]) return null;
    const addOptions = additionMatches(item.key);
    const showAddDropdown = (additionOpen[item.key] ?? false) && (additionQueries[item.key] ?? '').trim().length > 0;
    return (
      <div className="mt-2 -mx-1 space-y-2 rounded-2xl bg-surface p-3">
        {capabilities.usesModifiers && (
          <>
            <div className="text-xs font-bold text-muted">Adiciones de esta unidad</div>
            <div className="relative">
              <div className="pill flex items-center gap-2 px-3">
                <Search size={15} className="text-muted shrink-0" />
                <input
                  ref={(el) => { additionRefs.current[item.key] = el; }}
                  role="combobox"
                  aria-expanded={showAddDropdown}
                  aria-controls={`add-list-${item.key}`}
                  aria-autocomplete="list"
                  value={additionQueries[item.key] ?? ''}
                  onChange={(e) => {
                    setAdditionQueries((s) => ({ ...s, [item.key]: e.target.value }));
                    setAdditionOpen((s) => ({ ...s, [item.key]: true }));
                    setAdditionIndex((s) => ({ ...s, [item.key]: -1 }));
                  }}
                  onBlur={() => setAdditionOpen((s) => ({ ...s, [item.key]: false }))}
                  onKeyDown={(e) => onAdditionKeyDown(e, item.key, additionRefs.current[item.key])}
                  placeholder="Buscar adición..."
                  className="bg-transparent outline-none py-2.5 w-full text-sm"
                />
              </div>
              {showAddDropdown && (
                <div
                  id={`add-list-${item.key}`}
                  role="listbox"
                  className="card absolute left-0 right-0 top-[calc(100%+4px)] z-40 divide-y divide-line shadow-xl max-h-[40dvh] overflow-y-auto rounded-2xl"
                >
                  {addOptions.length === 0 ? (
                    <p className="p-3 text-xs text-muted text-center">Sin adiciones</p>
                  ) : (
                    addOptions.map((p, idx) => (
                      <button
                        key={p.id}
                        type="button"
                        role="option"
                        aria-selected={idx === (additionIndex[item.key] ?? -1)}
                        onPointerDown={(e) => e.preventDefault()}
                        onClick={() => selectAddition(item.key, p, additionRefs.current[item.key])}
                        className={`w-full touch flex items-center justify-between gap-2 px-3 py-2.5 text-left text-xs font-semibold ${
                          idx === (additionIndex[item.key] ?? -1) ? 'bg-accent/30' : 'hover:bg-surface2'
                        }`}
                      >
                        <span className="truncate">{p.name}</span>
                        <span className="shrink-0 text-muted">{money(p.price)}</span>
                      </button>
                    ))
                  )}
                </div>
              )}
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
            placeholder="Observación de esta unidad..."
            className="w-full rounded-xl bg-surface2 border border-line px-3 py-2.5 text-xs"
          />
        )}
        <button
          type="button"
          onClick={() => duplicateUnit(item)}
          className="touch w-full rounded-xl bg-surface2 border border-line text-xs font-bold flex items-center justify-center gap-1.5"
        >
          <Copy size={14} /> Duplicar esta unidad (con sus adiciones)
        </button>
      </div>
    );
  };

  const openCash = async (e) => {
    e.preventDefault();
    if (opening) return;
    setOpening(true);
    setCashError('');
    try {
      const res = await fetch('/api/cash-sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ openingCash: Number(openingCash || 0) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message ?? 'No se pudo abrir caja');
      setCashSession(data.item);
      setOpeningCash('');
    } catch (err) {
      setCashError(err.message);
    } finally {
      setOpening(false);
    }
  };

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
      if (!res.ok) {
        if (res.status === 409 && /abrir caja/i.test(data.error?.message ?? '')) setCashSession(null);
        throw new Error(data.error?.message ?? 'No se pudo guardar la comanda');
      }
      localStorage.setItem(
        'posant:lastClose',
        JSON.stringify({ table: closeForm.table, orderType: closeForm.orderType, gameId: closeForm.gameId })
      );
      const savedSale = data.sale ?? data.item;
      setLastSale(savedSale);
      setEditingSaleId(null);
      setItems([]);
      setProductQtyDrafts({});
      setActiveCategory('');
      setExpandedCategories({});
      setExpandedProducts({});
      setExpandedUnits({});
      setAdditionQueries({});
      setAdditionOpen({});
      setQ('');
      setAddQty('1');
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

  // Apertura obligatoria a pantalla completa antes de cualquier venta/comanda.
  if (cashSession === undefined) {
    return (
      <div className="fixed inset-0 z-50 bg-bg flex items-center justify-center p-5">
        <p className="text-sm text-muted">Verificando caja...</p>
      </div>
    );
  }
  if (!cashSession) {
    return (
      <div className="fixed inset-0 z-50 bg-bg overflow-y-auto flex items-center justify-center p-5">
        <form onSubmit={openCash} className="card w-full max-w-sm p-6 space-y-5">
          <div className="w-12 h-12 rounded-2xl bg-accent text-accentink flex items-center justify-center">
            <Wallet size={24} />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight">Abrir caja</h1>
            <p className="text-xs text-muted mt-1">
              Ingresa la base del día para habilitar ventas y comandas.
            </p>
          </div>
          {cashError && (
            <div className="rounded-2xl bg-danger/10 text-danger px-4 py-3 text-xs">{cashError}</div>
          )}
          <div>
            <label className="block text-xs font-bold text-muted mb-1.5" htmlFor="opening-cash">
              Base del día (fondo inicial)
            </label>
            <input
              id="opening-cash"
              type="number"
              inputMode="numeric"
              min="0"
              step="100"
              autoFocus
              value={openingCash}
              onChange={(e) => setOpeningCash(e.target.value)}
              placeholder="0"
              className="pill touch w-full px-4 text-xl font-extrabold"
            />
          </div>
          <button
            type="submit"
            disabled={opening}
            className="touch w-full rounded-2xl bg-accent text-accentink font-extrabold disabled:opacity-50"
          >
            {opening ? 'Abriendo...' : 'Abrir caja'}
          </button>
        </form>
      </div>
    );
  }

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

      {/* 1. Search-first: combobox + cantidad a agregar (crea N unidades independientes) */}
      <div className="relative">
        <div className="pill flex items-center gap-2 px-3 shadow-sm">
          <Search size={19} className="text-muted shrink-0" />
          <input
            ref={searchRef}
            autoFocus
            role="combobox"
            aria-expanded={showDropdown}
            aria-controls="pos-search-listbox"
            aria-autocomplete="list"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setDropdownOpen(true);
              setActiveIndex(-1);
            }}
            onFocus={() => q.trim() && setDropdownOpen(true)}
            onBlur={() => setDropdownOpen(false)}
            onKeyDown={onSearchKeyDown}
            placeholder="Buscar producto o escanear código..."
            className="bg-transparent outline-none py-3.5 min-w-0 flex-1 text-base font-medium"
          />
          <div className="flex items-center gap-1 border-l border-line pl-2 shrink-0" title="Unidades a agregar">
            <span className="text-xs font-bold text-muted">×</span>
            <input
              ref={addQtyRef}
              type="number"
              inputMode="numeric"
              min="1"
              max={MAX_UNITS_PER_ADD}
              aria-label="Cantidad de unidades a agregar"
              value={addQty}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setAddQty(e.target.value)}
              onKeyDown={onAddQtyKeyDown}
              className="w-12 h-11 text-center font-extrabold text-sm bg-transparent outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            />
          </div>
          {q && (
            <button
              type="button"
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => { setQ(''); setDropdownOpen(false); searchRef.current?.focus(); }}
              className="touch rounded-xl text-muted shrink-0"
              aria-label="Limpiar"
            >
              <X size={17} />
            </button>
          )}
        </div>

        {showDropdown && (
          <div
            id="pos-search-listbox"
            role="listbox"
            className="card absolute left-0 right-0 top-[calc(100%+6px)] z-40 divide-y divide-line shadow-xl max-h-[55dvh] overflow-y-auto"
          >
            {matches.length === 0 ? (
              <p className="p-4 text-sm text-muted text-center">Sin coincidencias</p>
            ) : (
              matches.map((p, idx) => (
                <button
                  key={p.id}
                  type="button"
                  role="option"
                  aria-selected={idx === activeIndex}
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => selectSearchMatch(p)}
                  className={`w-full touch flex items-center justify-between gap-3 px-4 py-3 text-left ${
                    idx === activeIndex ? 'bg-accent/30' : 'hover:bg-surface2'
                  }`}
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

      {/* 2. Chips SOLO de categorías con ítems agregados: reemplazan al acordeón y filtran la comanda */}
      {groupedCategories.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1 -mx-3 px-3">
          <button
            type="button"
            onClick={() => selectCategoryChip('')}
            className={`touch shrink-0 px-4 rounded-2xl text-xs font-bold border ${
              !effectiveActiveCategory ? 'bg-accent text-accentink border-accent' : 'bg-surface border-line'
            }`}
          >
            Todas
          </button>
          {groupedCategories.map((g) => (
            <button
              key={g.category}
              type="button"
              onClick={() => selectCategoryChip(g.category)}
              className={`touch shrink-0 px-4 rounded-2xl text-xs font-bold border ${
                effectiveActiveCategory === g.category ? 'bg-accent text-accentink border-accent' : 'bg-surface border-line'
              }`}
            >
              {g.category}
            </button>
          ))}
        </div>
      )}

      {/* 3. Acordeón = SOLO ítems agregados: categoría > producto global > una fila por unidad */}
      <div className="space-y-2">
        {visibleGroups.length === 0 && (
          <div className="card p-4 text-xs text-muted">
            {effectiveActiveCategory
              ? `Aún no hay ítems en ${effectiveActiveCategory}. Busca un producto arriba para agregar.`
              : 'Busca un producto arriba para empezar la comanda'}
          </div>
        )}
        {visibleGroups.map((group) => {
          const catOpen = !!expandedCategories[group.category];
          const hasAddDropdown = group.products.some((g) =>
            g.lines.some((u) => (additionOpen[u.key] ?? false) && (additionQueries[u.key] ?? '').trim().length > 0)
          );
          return (
            <div key={group.category} className={`card relative ${hasAddDropdown ? 'z-40' : ''}`}>
              <button
                type="button"
                onClick={() => setExpandedCategories((c) => ({ ...c, [group.category]: !c[group.category] }))}
                className={`w-full touch flex items-center justify-between gap-2 px-4 py-3.5 text-left rounded-t-[1.5rem] ${
                  catOpen ? '' : 'rounded-b-[1.5rem]'
                }`}
                aria-expanded={catOpen}
              >
                <div className="flex items-center gap-2 font-bold text-sm min-w-0">
                  {catOpen ? <ChevronDown size={17} className="shrink-0" /> : <ChevronRight size={17} className="shrink-0" />}
                  <span className="truncate">{group.category}</span>
                  <span className="text-[11px] text-muted shrink-0">×{group.count}</span>
                </div>
                <span className="text-sm font-bold shrink-0">{money(group.total)}</span>
              </button>

              {catOpen && (
                <div className="border-t border-line divide-y divide-line rounded-b-[1.5rem]">
                  {group.products.map((g) => {
                    const prodOpen = !!expandedProducts[g.productId];
                    const prodTotal = g.lines.reduce((s, u) => s + lineTotal(u), 0);
                    return (
                      <div key={g.productId}>
                        <div className="flex items-center gap-1 px-2 py-1">
                          <button
                            type="button"
                            onClick={() => setExpandedProducts((p) => ({ ...p, [g.productId]: !p[g.productId] }))}
                            className="touch flex-1 min-w-0 flex items-center gap-2 text-left rounded-xl px-1"
                            aria-expanded={prodOpen}
                          >
                            {prodOpen ? <ChevronDown size={16} className="shrink-0" /> : <ChevronRight size={16} className="shrink-0" />}
                            <span className="min-w-0 flex-1">
                              <span className="block font-semibold text-sm truncate">{g.product?.name}</span>
                              <span className="block text-[11px] font-bold">{money(prodTotal)}</span>
                            </span>
                          </button>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => decrementProduct(g.productId)}
                              className="touch rounded-xl flex items-center justify-center text-danger"
                              aria-label={`Quitar una unidad de ${g.product?.name}`}
                            >
                              <Minus size={16} />
                            </button>
                            <input
                              type="number"
                              inputMode="numeric"
                              min="0"
                              max={MAX_UNITS_PER_ADD}
                              aria-label={`Cantidad de unidades de ${g.product?.name}`}
                              value={productQtyDrafts[g.productId] ?? String(g.lines.length)}
                              onFocus={(e) => e.target.select()}
                              onChange={(e) => setProductQtyDrafts((d) => ({ ...d, [g.productId]: e.target.value }))}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  setProductQuantity(g.productId, e.currentTarget.value, g.product);
                                  e.currentTarget.select();
                                } else if (e.key === 'Escape') {
                                  e.preventDefault();
                                  setProductQtyDrafts((d) => ({ ...d, [g.productId]: undefined }));
                                  e.currentTarget.blur();
                                }
                              }}
                              onBlur={(e) => setProductQuantity(g.productId, e.currentTarget.value, g.product)}
                              className="w-12 h-11 text-center font-extrabold text-sm bg-surface2 border border-line rounded-xl outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                            />
                            <button
                              type="button"
                              onClick={() => addUnits(g.product, 1)}
                              className="touch rounded-xl bg-accent text-accentink flex items-center justify-center"
                              aria-label={`Agregar una unidad de ${g.product?.name}`}
                            >
                              <Plus size={16} />
                            </button>
                          </div>
                        </div>

                        {prodOpen && (
                          <div className="px-2 pb-2 space-y-1.5">
                            {g.lines.map((unit, idx) => {
                              const unitOpen = !!expandedUnits[unit.key];
                              return (
                                <div key={unit.key} className="rounded-2xl bg-surface2 p-2">
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => removeUnit(unit.key)}
                                      className="touch rounded-xl flex items-center justify-center text-danger shrink-0"
                                      aria-label={`Quitar unidad ${idx + 1} de ${g.product?.name}`}
                                    >
                                      <Minus size={16} />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setExpandedUnits((u) => ({ ...u, [unit.key]: !u[unit.key] }))}
                                      className="touch flex-1 min-w-0 flex items-center gap-1.5 text-left rounded-xl px-1"
                                      aria-expanded={unitOpen}
                                    >
                                      {unitOpen ? <ChevronDown size={15} className="shrink-0" /> : <ChevronRight size={15} className="shrink-0" />}
                                      <span className="text-xs font-semibold shrink-0">#{idx + 1}</span>
                                      <span className="text-[11px] text-muted truncate">
                                        {unit.additions.map((a) => `+ ${a.name}`).join(', ')}
                                        {unit.observation ? `${unit.additions.length ? ' · ' : ''}“${unit.observation}”` : ''}
                                        {!unit.additions.length && !unit.observation ? money(unit.unitPrice) : ''}
                                      </span>
                                      <span className="ml-auto text-xs font-bold shrink-0">{money(lineTotal(unit))}</span>
                                    </button>
                                  </div>
                                  {renderUnitDetail(unit)}
                                </div>
                              );
                            })}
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

      {/* 4. Barra compacta de totales (sin bloque duplicado de Comanda) */}
      <div className="card px-4 py-3 flex items-center justify-between gap-2">
        <div>
          <div className="text-[11px] text-muted">{unitCount} {unitCount === 1 ? 'unidad' : 'unidades'}</div>
          <div className="text-xl font-extrabold">{money(total)}</div>
        </div>
        {unitCount > 0 && (
          <button
            type="button"
            onClick={() => {
              setItems([]);
              setProductQtyDrafts({});
              setExpandedCategories({});
              setExpandedProducts({});
              setExpandedUnits({});
              setAdditionQueries({});
              setAdditionOpen({});
            }}
            className="text-xs text-danger font-semibold touch"
          >
            Vaciar
          </button>
        )}
      </div>

      {/* 5. Cierre de comanda */}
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
          <div className="grid grid-cols-2 gap-2">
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
