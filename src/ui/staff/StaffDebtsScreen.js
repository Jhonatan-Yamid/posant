'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Users, X } from 'lucide-react';
import { useApp } from '@/ui/layout/AppProvider';

const money = (n) => `$${Number(n ?? 0).toLocaleString('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

export default function StaffDebtsScreen() {
  const { role } = useApp();
  const [items, setItems] = useState([]);
  const [users, setUsers] = useState([]);
  const [totalPending, setTotalPending] = useState(0);
  const [paidFilter, setPaidFilter] = useState('false');
  const [userId, setUserId] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [detail, setDetail] = useState(null);

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (paidFilter) params.set('paid', paidFilter);
    if (userId) params.set('userId', userId);
    const res = await fetch(`/api/staff-debts?${params}`);
    const d = await res.json();
    if (!res.ok) { setError(d.error?.message ?? 'No se pudo cargar'); return; }
    setItems(d.items ?? []);
    setUsers(d.users ?? []);
    setTotalPending(d.totalPending ?? 0);
  }, [paidFilter, userId]);

  useEffect(() => { Promise.resolve().then(() => { load(); }); }, [load]);

  const markPaid = async (sale) => {
    if (!confirm(`¿Marcar como pagada la factura #${sale.id} de ${sale.staffUser?.username ?? 'personal'} por ${money(sale.staffDebtAmount)}?`)) return;
    setBusyId(sale.id); setError(''); setNotice('');
    try {
      const res = await fetch(`/api/staff-debts/${sale.id}/pay`, { method: 'POST' });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error?.message ?? 'No se pudo marcar como pagada');
      setNotice(`Factura #${sale.id} marcada como pagada`);
      await load();
    } catch (e) { setError(e.message); } finally { setBusyId(null); }
  };

  const grouped = useMemo(() => {
    const map = new Map();
    for (const i of items) {
      const k = String(i.staffUser?.id ?? 'unknown');
      if (!map.has(k)) map.set(k, { user: i.staffUser, count: 0, pending: 0, items: [] });
      const g = map.get(k);
      g.count += 1;
      if (!i.staffDebtPaidAt) g.pending += Number(i.staffDebtAmount);
      g.items.push(i);
    }
    return [...map.values()];
  }, [items]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-extrabold tracking-tight flex items-center gap-2"><Users size={20} /> Consumo personal / Nómina</h1>
        <span className="pill px-3 py-2 text-xs font-bold">Pendiente: {money(totalPending)}</span>
      </div>
      {notice && <div className="rounded-2xl bg-ok/10 text-ok px-4 py-2 text-xs font-medium">{notice}</div>}
      {error && <div className="rounded-2xl bg-danger/10 text-danger px-4 py-2 text-xs font-medium">{error}</div>}

      <div className="flex flex-wrap gap-2">
        {([
          ['false', 'Pendientes'],
          ['true', 'Pagadas'],
          ['', 'Todas'],
        ]).map(([val, label]) => (
          <button key={label} type="button" onClick={() => setPaidFilter(val)} className={`touch px-4 rounded-2xl text-xs font-bold border ${paidFilter === val ? 'bg-accent text-accentink border-accent' : 'bg-surface border-line'}`}>{label}</button>
        ))}
        {role === 'ADMIN' && (
          <select value={userId} onChange={(e) => setUserId(e.target.value)} aria-label="Filtrar por usuario" className="pill px-3 py-2 text-xs font-bold bg-surface outline-none">
            <option value="">Todos los usuarios</option>
            {users.map((u) => <option key={u.id} value={u.id}>{u.username}</option>)}
          </select>
        )}
      </div>

      {grouped.length === 0 && <p className="card p-6 text-sm text-muted text-center">Sin facturas para este filtro</p>}

      {grouped.map((g) => (
        <section key={String(g.user?.id)} className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <h2 className="font-extrabold text-sm">{g.user?.username ?? 'Personal'}</h2>
            <span className="text-xs font-bold text-muted">Saldo pendiente: {money(g.pending)} · {g.count} facturas</span>
          </div>
          <div className="card divide-y divide-line overflow-x-auto">
            <table className="w-full text-xs min-w-[560px]">
              <thead className="bg-surface text-muted text-left"><tr><th className="p-3">#</th><th className="p-3">Fecha</th><th className="p-3">Subtotal</th><th className="p-3">Desc. personal</th><th className="p-3">Deuda</th><th className="p-3">Estado</th><th className="p-3"></th></tr></thead>
              <tbody>
                {g.items.map((i) => (
                  <tr key={i.id}>
                    <td className="p-3 font-bold">#{i.id}</td>
                    <td className="p-3 whitespace-nowrap">{new Date(i.createdAt).toLocaleString('es-CO')}</td>
                    <td className="p-3">{money(i.subtotal)}</td>
                    <td className="p-3 text-good">-{money(i.staffDiscountAmount)} ({i.staffDiscountPercent}%)</td>
                    <td className="p-3 font-extrabold">{money(i.staffDebtAmount)}</td>
                    <td className="p-3">{i.staffDebtPaidAt ? <span className="text-ok font-bold">Pagada</span> : <span className="text-danger font-bold">Pendiente</span>}</td>
                    <td className="p-3 flex gap-2 justify-end">
                      <button type="button" onClick={() => setDetail(i)} className="pill px-3 py-1.5 text-[11px] font-bold">Ver factura</button>
                      {role === 'ADMIN' && !i.staffDebtPaidAt && (
                        <button type="button" disabled={busyId === i.id} onClick={() => markPaid(i)} className="touch px-3 py-1.5 rounded-xl bg-accent text-accentink text-[11px] font-extrabold flex items-center gap-1 disabled:opacity-50"><CheckCircle2 size={13} /> {busyId === i.id ? '...' : 'Marcar pagado'}</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      {detail && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-3" onClick={() => setDetail(null)}>
          <div className="card w-full max-w-lg max-h-[85vh] overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="p-4 border-b border-line flex items-center justify-between">
              <h2 className="font-extrabold">Factura #{detail.id} · {detail.staffUser?.username}</h2>
              <button type="button" onClick={() => setDetail(null)} className="touch w-10 rounded-xl border border-line bg-surface flex items-center justify-center" aria-label="Cerrar"><X size={18} /></button>
            </div>
            <div className="p-4 space-y-2 text-xs overflow-auto">
              <p className="text-muted">{new Date(detail.createdAt).toLocaleString('es-CO')} · Registró {detail.createdBy?.username ?? '-'}</p>
              <div className="divide-y divide-line">
                {detail.products.map((p) => (
                  <div key={p.id} className="py-2 flex justify-between gap-2">
                    <span>{p.quantity}× {p.name}{p.additions?.length ? ` (+${p.additions.map((a) => a.name).join(', ')})` : ''}</span>
                    <span className="font-bold">{money(p.quantity * (Number(p.unitPrice) + (p.additions ?? []).reduce((s, a) => s + Number(a.price), 0)))}</span>
                  </div>
                ))}
              </div>
              <div className="border-t border-line pt-2 space-y-1">
                <div className="flex justify-between"><span>Subtotal</span><span>{money(detail.subtotal)}</span></div>
                <div className="flex justify-between text-good"><span>Descuento personal ({detail.staffDiscountPercent}%)</span><span>-{money(detail.staffDiscountAmount)}</span></div>
                <div className="flex justify-between font-extrabold text-sm"><span>Deuda a nómina</span><span>{money(detail.staffDebtAmount)}</span></div>
                {detail.staffDebtPaidAt && <p className="text-ok font-bold pt-2">Pagada el {new Date(detail.staffDebtPaidAt).toLocaleString('es-CO')} por {detail.staffDebtPaidBy?.username ?? '-'}</p>}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
