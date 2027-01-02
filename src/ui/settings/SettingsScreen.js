'use client';

import { useCallback, useEffect, useState } from 'react';
import { Settings, Save, Cloud, Mail, CheckCircle2 } from 'lucide-react';
import { useApp } from '@/ui/layout/AppProvider';

const CAPABILITY_FLAGS = [
  ['usesTables', 'Mesas'],
  ['usesModifiers', 'Adiciones / modificadores'],
  ['usesKitchenNotes', 'Observaciones de cocina'],
  ['usesDeliveryAddress', 'Dirección de domicilio'],
  ['usesGames', 'Juegos de mesa'],
  ['usesThermalPrint', 'Impresión térmica'],
];

export default function SettingsScreen() {
  const { role, capabilities: effectiveCaps } = useApp();
  const editable = role === 'ADMIN';
  const [tenant, setTenant] = useState(null);
  const [branches, setBranches] = useState([]);
  const [branchId, setBranchId] = useState(null);
  const [form, setForm] = useState({});
  const [branchForm, setBranchForm] = useState({});
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch('/api/settings');
    if (!res.ok) return;
    const d = await res.json();
    setTenant(d.tenant);
    setBranches(d.branches ?? []);
    setBranchId((cur) => cur ?? d.tenant?.defaultBranchId ?? d.branches?.[0]?.id ?? null);
    setForm({
      name: d.tenant?.name ?? '',
      nit: d.tenant?.nit ?? '',
      themeMode: d.tenant?.themeMode ?? 'LIGHT',
      primaryColor: d.tenant?.primaryColor ?? '#FEDB71',
      logoUrl: d.tenant?.logoUrl ?? '',
      taxPercentage: d.tenant?.taxPercentage ?? 0,
      staffDiscountPercent: d.tenant?.staffDiscountPercent ?? 0,
      rappiMarginPercent: d.tenant?.rappiMarginPercent ?? 35,
      stockZeroPolicy: d.tenant?.stockZeroPolicy ?? 'BLOCK',
      capabilities: d.tenant?.capabilities ?? {},
      cloudinaryCloudName: d.tenant?.cloudinaryCloudName ?? '',
      cloudinaryApiKey: d.tenant?.cloudinaryApiKey ?? '',
      cloudinaryApiSecret: '',
      cloudinaryFolder: d.tenant?.cloudinaryFolder ?? '',
      imapUser: d.tenant?.imapUser ?? '',
      imapPassword: '',
      imapHost: d.tenant?.imapHost ?? '',
      imapPort: d.tenant?.imapPort ?? '',
      imapMailbox: d.tenant?.imapMailbox ?? '',
      imapSender: d.tenant?.imapSender ?? '',
    });
    const b = (d.branches ?? []).find((x) => x.id === (branchId ?? d.branches?.[0]?.id));
    setBranchForm({
      branchName: b?.name ?? '',
      branchAddress: b?.address ?? '',
      branchPhone: b?.phone ?? '',
      printerApi: b?.printerApi ?? '',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    Promise.resolve().then(() => { load(); });
  }, [load]);

  const persist = async (extra = {}) => {
    const res = await fetch('/api/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...form,
        taxPercentage: Number(form.taxPercentage || 0),
        staffDiscountPercent: Number(form.staffDiscountPercent || 0),
        rappiMarginPercent: Number(form.rappiMarginPercent ?? 35),
        imapPort: form.imapPort === '' || form.imapPort == null ? null : Number(form.imapPort),
        branchId,
        ...branchForm,
        ...extra,
      }),
    });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error?.message ?? 'No se pudo guardar');
    return d;
  };

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setNotice('');
    setError('');
    try {
      await persist();
      setNotice('Configuración guardada');
      await load();
      window.location.reload();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const testCloudinary = async () => {
    setTesting(true);
    setNotice('');
    setError('');
    try {
      await persist();
      const res = await fetch('/api/settings/test-cloudinary', { method: 'POST' });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error?.message ?? 'No se pudo conectar con Cloudinary');
      setNotice('Conexión con Cloudinary verificada');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setTesting(false);
    }
  };

  const clearCloudinary = async () => {
    setSaving(true);
    setNotice('');
    setError('');
    try {
      await persist({ clearCloudinary: true });
      window.location.reload();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const testImap = async () => {
    setTesting(true);
    setNotice('');
    setError('');
    try {
      await persist();
      const res = await fetch('/api/settings/test-imap', { method: 'POST' });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error?.message ?? 'No se pudo conectar al correo IMAP');
      if (!d.ok) throw new Error('No se pudo conectar al correo IMAP; revise las credenciales');
      setNotice('Conexión con el correo IMAP verificada');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setTesting(false);
    }
  };

  const clearImap = async () => {
    setSaving(true);
    setNotice('');
    setError('');
    try {
      await persist({ clearImap: true });
      window.location.reload();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const toggleCap = (key) =>
    setForm((f) => ({ ...f, capabilities: { ...f.capabilities, [key]: !effectiveCaps[key] } }));

  return (
    <form onSubmit={save} className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold tracking-tight flex items-center gap-2"><Settings size={20} /> Configuración</h1>
        {editable && (
          <button type="submit" disabled={saving} className="touch px-5 rounded-2xl bg-accent text-accentink font-bold flex items-center gap-1.5">
            <Save size={16} /> {saving ? 'Guardando...' : 'Guardar'}
          </button>
        )}
      </div>
      {notice && <div className="rounded-2xl bg-ok/10 text-ok px-4 py-2 text-xs font-medium">{notice}</div>}
      {error && <div className="rounded-2xl bg-danger/10 text-danger px-4 py-2 text-xs font-medium">{error}</div>}

      <section className="card p-5 space-y-4">
        <h2 className="font-extrabold text-sm">Empresa / Marca (Tenant)</h2>
        <div className="grid sm:grid-cols-2 gap-3">
          {[
            ['name', 'Nombre comercial', 'text'],
            ['nit', 'NIT', 'text'],
            ['primaryColor', 'Color principal', 'color'],
            ['logoUrl', 'URL del logo', 'text'],
          ].map(([key, label, type]) => (
            <div key={key}>
              <label className="block text-xs font-semibold text-muted mb-1">{label}</label>
              <input
                type={type}
                disabled={!editable}
                value={form[key] ?? ''}
                onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
                className="w-full rounded-2xl bg-surface2 border border-line px-4 py-3 text-sm disabled:opacity-70"
              />
            </div>
          ))}
          <div>
            <label className="block text-xs font-semibold text-muted mb-1">Tema</label>
            <select
              disabled={!editable}
              value={form.themeMode ?? 'LIGHT'}
              onChange={(e) => setForm((f) => ({ ...f, themeMode: e.target.value }))}
              className="w-full rounded-2xl bg-surface2 border border-line px-4 py-3 text-sm disabled:opacity-70"
            >
              <option value="LIGHT">Claro</option>
              <option value="DARK">Oscuro</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted mb-1">Descuento personal / nómina (%)</label>
            <input
              type="number"
              min="0"
              max="100"
              step="0.01"
              disabled={!editable}
              value={form.staffDiscountPercent ?? 0}
              onChange={(e) => setForm((f) => ({ ...f, staffDiscountPercent: e.target.value }))}
              className="w-full rounded-2xl bg-surface2 border border-line px-4 py-3 text-sm disabled:opacity-70"
            />
            <p className="text-[11px] text-muted mt-1">Aplica a productos no exentos en ventas «Para mí»; se registra como deuda de nómina sin afectar caja.</p>
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted mb-1">Porcentaje aplicación Rappi (%)</label>
            <input
              type="number"
              min="0"
              max="100"
              step="0.01"
              disabled={!editable}
              value={form.rappiMarginPercent ?? 35}
              onChange={(e) => setForm((f) => ({ ...f, rappiMarginPercent: e.target.value }))}
              className="w-full rounded-2xl bg-surface2 border border-line px-4 py-3 text-sm disabled:opacity-70"
            />
            <p className="text-[11px] text-muted mt-1">Precio Rappi calculado automáticamente = precio normal + este porcentaje (35% por defecto). No se edita por producto.</p>
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted mb-1">Política de stock en 0</label>
            <select
              disabled={!editable}
              value={form.stockZeroPolicy ?? 'BLOCK'}
              onChange={(e) => setForm((f) => ({ ...f, stockZeroPolicy: e.target.value }))}
              className="w-full rounded-2xl bg-surface2 border border-line px-4 py-3 text-sm disabled:opacity-70"
            >
              <option value="BLOCK">BLOCK (bloquear venta)</option>
              <option value="CLAMP_ZERO">CLAMP_ZERO (permitir con alerta)</option>
            </select>
          </div>
        </div>
      </section>

      <section className="card p-5 space-y-3">
        <h2 className="font-extrabold text-sm flex items-center gap-2"><Cloud size={16} /> Cloudinary (comprobantes de proveedores)</h2>
        <p className="text-xs text-muted">
          Credenciales propias de esta empresa, guardadas cifradas. El API Secret nunca se muestra una vez guardado: déjelo vacío para conservarlo.
        </p>
        <div className="flex items-center gap-2 text-xs font-semibold">
          {tenant?.cloudinaryConfigured ? (
            <span className="inline-flex items-center gap-1 text-ok"><CheckCircle2 size={15} /> Configurado</span>
          ) : (
            <span className="text-muted">Sin configurar</span>
          )}
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          {[
            ['cloudinaryCloudName', 'Cloud name'],
            ['cloudinaryApiKey', 'API key'],
            ['cloudinaryApiSecret', 'API secret (nuevo / conservar si vacío)'],
            ['cloudinaryFolder', 'Carpeta (opcional)'],
          ].map(([key, label]) => (
            <div key={key}>
              <label className="block text-xs font-semibold text-muted mb-1">{label}</label>
              <input
                type={key === 'cloudinaryApiSecret' ? 'password' : 'text'}
                autoComplete="off"
                disabled={!editable}
                value={form[key] ?? ''}
                onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
                placeholder={key === 'cloudinaryFolder' ? `posant/tenant-${tenant?.id}/providers` : undefined}
                className="w-full rounded-2xl bg-surface2 border border-line px-4 py-3 text-sm disabled:opacity-70"
              />
            </div>
          ))}
        </div>
        {editable && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={testCloudinary}
              disabled={testing || saving}
              className="touch px-4 rounded-2xl bg-surface border border-line font-bold text-xs disabled:opacity-50"
            >
              {testing ? 'Probando...' : 'Probar conexión'}
            </button>
            {tenant?.cloudinaryConfigured && (
              <button
                type="button"
                onClick={clearCloudinary}
                disabled={saving || testing}
                className="touch px-4 rounded-2xl text-danger text-xs font-bold disabled:opacity-50"
              >
                Quitar credenciales
              </button>
            )}
          </div>
        )}
      </section>

      <section className="card p-5 space-y-3">
        <h2 className="font-extrabold text-sm flex items-center gap-2"><Mail size={16} /> Correo de transferencias (IMAP)</h2>
        <p className="text-xs text-muted">
          Correo propio de esta empresa para «Verificar transferencias» en Ventas del día. Use una contraseña de aplicación;
          las credenciales se guardan cifradas y la contraseña nunca se vuelve a mostrar (déjela vacía para conservarla).
        </p>
        <div className="flex items-center gap-2 text-xs font-semibold">
          {tenant?.imapConfigured ? (
            <span className="inline-flex items-center gap-1 text-ok"><CheckCircle2 size={15} /> Configurado</span>
          ) : (
            <span className="text-muted">Sin configurar</span>
          )}
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          {[
            ['imapUser', 'Correo (usuario IMAP)', 'email'],
            ['imapPassword', 'Contraseña de aplicación (nueva / conservar si vacía)', 'password'],
            ['imapHost', 'Servidor IMAP (opcional)', 'text'],
            ['imapPort', 'Puerto (opcional)', 'number'],
            ['imapMailbox', 'Buzón (opcional)', 'text'],
            ['imapSender', 'Remitente preferido (opcional)', 'text'],
          ].map(([key, label, type]) => (
            <div key={key}>
              <label className="block text-xs font-semibold text-muted mb-1">{label}</label>
              <input
                type={type}
                autoComplete="off"
                disabled={!editable}
                value={form[key] ?? ''}
                onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
                placeholder={
                  key === 'imapHost' ? 'imap.gmail.com'
                    : key === 'imapPort' ? '993'
                      : key === 'imapMailbox' ? 'INBOX'
                        : key === 'imapSender' ? 'alertasynotificaciones@ayn.notificacionesbancolombia.com'
                          : undefined
                }
                className="w-full rounded-2xl bg-surface2 border border-line px-4 py-3 text-sm disabled:opacity-70"
              />
            </div>
          ))}
        </div>
        {editable && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={testImap}
              disabled={testing || saving}
              className="touch px-4 rounded-2xl bg-surface border border-line font-bold text-xs disabled:opacity-50"
            >
              {testing ? 'Probando...' : 'Probar conexión'}
            </button>
            {tenant?.imapConfigured && (
              <button
                type="button"
                onClick={clearImap}
                disabled={saving || testing}
                className="touch px-4 rounded-2xl text-danger text-xs font-bold disabled:opacity-50"
              >
                Quitar credenciales
              </button>
            )}
          </div>
        )}
      </section>

      <section className="card p-5 space-y-3">
        <h2 className="font-extrabold text-sm">Sucursal / Operación (Branch)</h2>
        <select
          disabled={!editable || branches.length <= 1}
          value={branchId ?? ''}
          onChange={(e) => {
            const id = Number(e.target.value);
            setBranchId(id);
            const b = branches.find((x) => x.id === id);
            setBranchForm({
              branchName: b?.name ?? '',
              branchAddress: b?.address ?? '',
              branchPhone: b?.phone ?? '',
              printerApi: b?.printerApi ?? '',
            });
          }}
          className="w-full rounded-2xl bg-surface2 border border-line px-4 py-3 text-sm"
        >
          {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <div className="grid sm:grid-cols-2 gap-3">
          {[
            ['branchName', 'Nombre de sucursal'],
            ['branchPhone', 'Teléfono'],
            ['branchAddress', 'Dirección'],
            ['printerApi', 'API impresora térmica (URL)'],
          ].map(([key, label]) => (
            <div key={key}>
              <label className="block text-xs font-semibold text-muted mb-1">{label}</label>
              <input
                disabled={!editable}
                value={branchForm[key] ?? ''}
                onChange={(e) => setBranchForm((f) => ({ ...f, [key]: e.target.value }))}
                className="w-full rounded-2xl bg-surface2 border border-line px-4 py-3 text-sm disabled:opacity-70"
              />
            </div>
          ))}
        </div>
      </section>

      <section className="card p-5 space-y-3">
        <div>
          <h2 className="font-extrabold text-sm">Capacidades (CapabilityRegistry)</h2>
          <p className="text-xs text-muted">Perfil: {tenant?.type ?? 'HYBRID'} · Inventario: {effectiveCaps?.inventoryMode}</p>
        </div>
        <div className="grid sm:grid-cols-2 gap-2">
          {CAPABILITY_FLAGS.map(([key, label]) => (
            <label key={key} className="flex items-center gap-3 rounded-2xl bg-surface2 px-4 py-3 text-sm cursor-pointer">
              <input
                type="checkbox"
                disabled={!editable}
                checked={!!effectiveCaps?.[key]}
                onChange={() => toggleCap(key)}
                className="w-5 h-5 accent-accent"
              />
              <span className="flex-1">{label}</span>
            </label>
          ))}
        </div>
        <div>
          <label className="block text-xs font-semibold text-muted mb-1">Modo de inventario</label>
          <select
            disabled={!editable}
            value={effectiveCaps?.inventoryMode ?? 'RECIPE_FIRST_ELSE_DIRECT'}
            onChange={(e) =>
              setForm((f) => ({ ...f, capabilities: { ...f.capabilities, inventoryMode: e.target.value } }))
            }
            className="w-full rounded-2xl bg-surface2 border border-line px-4 py-3 text-sm"
          >
            <option value="RECIPE_FIRST_ELSE_DIRECT">Receta primero, si no directo</option>
            <option value="DIRECT_ONLY">Solo stock directo</option>
          </select>
        </div>
      </section>
    </form>
  );
}
