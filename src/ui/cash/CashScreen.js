'use client';

import { useCallback, useEffect, useState } from 'react';
import { Wallet, Lock, Unlock } from 'lucide-react';
import { can } from '@/config/permissions';
import { useApp } from '@/ui/layout/AppProvider';

const money = (n) => `$${Number(n ?? 0).toLocaleString('es-CO')}`;

export default function CashScreen() {
  const { role } = useApp();
  const [session, setSession] = useState(null);
  const [history, setHistory] = useState([]);
  const [openingCash, setOpeningCash] = useState('0');
  const [declared, setDeclared] = useState({ declaredCash: '', declaredCard: '', declaredTrans: '', notes: '' });
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const [cur, hist] = await Promise.all([
      fetch('/api/cash-sessions').then((r) => r.json()),
      fetch('/api/cash-sessions?history=true').then((r) => r.json()),
    ]);
    setSession(cur.item ?? null);
    setHistory(hist.items ?? []);
    if (cur.item) {
      setDeclared({
        declaredCash: String(cur.item.expectedCash ?? 0),
        declaredCard: String(cur.item.expectedCard ?? 0),
        declaredTrans: String(cur.item.expectedTrans ?? 0),
        notes: '',
      });
    }
  }, []);

  useEffect(() => {
    Promise.resolve().then(() => { load(); });
  }, [load]);

  const open = async () => {
    setSaving(true);
    const res = await fetch('/api/cash-sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ openingCash: Number(openingCash || 0) }),
    });
    const d = await res.json();
    setSaving(false);
    if (!res.ok) { setNotice(d.error?.message ?? 'Error'); return; }
    setNotice('Caja abierta');
    load();
  };

  const close = async () => {
    setSaving(true);
    const res = await fetch(`/api/cash-sessions/${session.id}/close`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        declaredCash: Number(declared.declaredCash || 0),
        declaredCard: Number(declared.declaredCard || 0),
        declaredTrans: Number(declared.declaredTrans || 0),
        notes: declared.notes || null,
      }),
    });
    const d = await res.json();
    setSaving(false);
    if (!res.ok) { setNotice(d.error?.message ?? 'Error'); return; }
    setNotice(`Caja cerrada · Diferencia ${money(d.item.differenceCash)}`);
    load();
  };

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold tracking-tight">Caja / Mesas</h1>
      {notice && <div className="rounded-2xl bg-accent/30 border border-line px-4 py-2 text-xs font-medium">{notice}</div>}

      {session ? (
        <div className="card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-extrabold">
              <Unlock size={18} /> Caja abierta #{session.id}
            </div>
            <span className="text-xs text-muted">{new Date(session.openedAt).toLocaleString('es-CO')}</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {[
              ['Fondo inicial', money(session.openingCash)],
              ['Esperado efectivo', money(session.expectedCash)],
              ['Esperado datáfono', money(session.expectedCard)],
              ['Esperado transferencia', money(session.expectedTrans)],
            ].map(([l, v]) => (
              <div key={l} className="rounded-2xl bg-surface2 p-3">
                <div className="text-[11px] text-muted">{l}</div>
                <div className="font-extrabold text-base">{v}</div>
              </div>
            ))}
          </div>
          {can(role, 'cash:close') && (
            <div className="space-y-3 border-t border-line pt-4">
              <div className="text-sm font-bold">Cierre de caja (declarado)</div>
              {[
                ['declaredCash', 'Efectivo'],
                ['declaredCard', 'Datáfono'],
                ['declaredTrans', 'Transferencia'],
              ].map(([key, label]) => (
                <div key={key} className="flex items-center gap-3">
                  <span className="text-xs text-muted w-28">{label}</span>
                  <input
                    type="number"
                    value={declared[key]}
                    onChange={(e) => setDeclared((d) => ({ ...d, [key]: e.target.value }))}
                    className="flex-1 rounded-xl bg-surface2 border border-line px-3 py-2.5 text-sm"
                  />
                </div>
              ))}
              <input
                value={declared.notes}
                onChange={(e) => setDeclared((d) => ({ ...d, notes: e.target.value }))}
                placeholder="Notas de cierre"
                className="w-full rounded-xl bg-surface2 border border-line px-3 py-2.5 text-sm"
              />
              <div className="text-xs font-bold">
                Diferencia efectivo:{' '}
                <span className={Number(declared.declaredCash) - Number(session.expectedCash) === 0 ? 'text-ok' : 'text-danger'}>
                  {money(Number(declared.declaredCash) - Number(session.expectedCash))}
                </span>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={close}
                className="touch w-full rounded-2xl bg-accent text-accentink font-extrabold flex items-center justify-center gap-2"
              >
                <Lock size={17} /> {saving ? 'Cerrando...' : 'Cerrar caja'}
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="card p-5 space-y-3">
          <div className="font-bold flex items-center gap-2"><Wallet size={18} /> Abrir caja</div>
          <input
            type="number"
            value={openingCash}
            onChange={(e) => setOpeningCash(e.target.value)}
            placeholder="Fondo inicial"
            className="w-full rounded-2xl bg-surface2 border border-line px-4 py-3 text-base font-bold"
          />
          <button
            type="button"
            disabled={saving || !can(role, 'cash:open')}
            onClick={open}
            className="touch w-full rounded-2xl bg-accent text-accentink font-extrabold"
          >
            {saving ? 'Abriendo...' : 'Abrir caja'}
          </button>
        </div>
      )}

      <div className="space-y-2">
        <h2 className="font-extrabold text-base">Historial de cierres</h2>
        <div className="card divide-y divide-line overflow-hidden">
          {history.length === 0 && <p className="p-5 text-sm text-muted text-center">Sin sesiones</p>}
          {history.map((s) => (
            <div key={s.id} className="p-4 flex items-center justify-between gap-2 text-xs">
              <div>
                <div className="font-bold">Sesión #{s.id} · {s.closedAt ? 'Cerrada' : 'Abierta'}</div>
                <div className="text-muted">{new Date(s.openedAt).toLocaleString('es-CO')}</div>
              </div>
              <div className="text-right">
                <div className="font-extrabold">{money(s.expectedCash)}</div>
                {s.differenceCash != null && <div className="text-muted">Dif. {money(s.differenceCash)}</div>}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
