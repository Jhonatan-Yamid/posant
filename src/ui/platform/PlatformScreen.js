'use client';

import { useCallback, useEffect, useState } from 'react';
import { signOut } from 'next-auth/react';
import { LogOut, Plus, Building2 } from 'lucide-react';

const INITIAL = {
  slug: '',
  name: '',
  type: 'RESTAURANT',
  nit: '',
  branchName: 'Sede Principal',
  adminEmail: 'admin@empresa.com',
  adminUsername: 'admin',
  adminPassword: '',
  themeMode: 'LIGHT',
  primaryColor: '#FEDB71',
  stockZeroPolicy: 'BLOCK',
};

const inputClass = 'w-full rounded-2xl bg-surface2 border border-line px-4 py-3 text-sm outline-none';
const labelClass = 'block text-xs font-semibold text-muted mb-1.5';

export default function PlatformScreen() {
  const [form, setForm] = useState(INITIAL);
  const [tenants, setTenants] = useState([]);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch('/api/platform/tenants');
    if (!res.ok) return;
    const data = await res.json();
    setTenants(data.items ?? []);
  }, []);

  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/platform/tenants', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, nit: form.nit || null }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message ?? 'No se pudo crear la empresa');
      setNotice(`Empresa "${data.tenant.name}" creada (slug: ${data.tenant.slug}). Ingrese con ${data.admin.email} y la contraseña definida.`);
      setForm({ ...INITIAL, themeMode: form.themeMode, primaryColor: form.primaryColor });
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="min-h-dvh bg-bg px-4 py-6 md:px-8">
      <div className="max-w-4xl mx-auto space-y-6">
        <header className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-accent text-accentink flex items-center justify-center font-black text-xl">P</div>
            <div>
              <h1 className="text-xl font-extrabold tracking-tight">Panel de plataforma</h1>
              <p className="text-xs text-muted">Alta de empresas · acceso exclusivo SUPERADMIN</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => signOut({ callbackUrl: '/login' })}
            className="touch rounded-2xl bg-surface border border-line px-4 flex items-center gap-2 text-xs font-bold"
          >
            <LogOut size={16} /> Salir
          </button>
        </header>

        {notice && (
          <div className="rounded-2xl bg-accent/30 border border-line px-4 py-3 text-sm font-medium flex justify-between gap-3">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice('')} className="font-bold" aria-label="Cerrar aviso">✕</button>
          </div>
        )}
        {error && <div className="rounded-2xl bg-danger/10 text-danger px-4 py-3 text-sm">{error}</div>}

        <section className="card p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Plus size={18} />
            <h2 className="font-extrabold">Nueva empresa</h2>
          </div>
          <form onSubmit={submit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              ['slug', 'Slug (sin espacios)', 'ej. mi-tienda', 'text', true],
              ['name', 'Nombre de la empresa', 'Mi Tienda', 'text', true],
              ['type', 'Perfil de negocio', '', 'select', true],
              ['nit', 'NIT (opcional)', '900.111.222-3', 'text', false],
              ['branchName', 'Sucursal inicial', 'Sede Principal', 'text', true],
              ['adminEmail', 'Correo del administrador', 'admin@empresa.com', 'email', true],
              ['adminUsername', 'Usuario del administrador', 'admin', 'text', true],
              ['adminPassword', 'Contraseña del administrador', 'mínimo 6 caracteres', 'password', true],
              ['themeMode', 'Tema', '', 'select', true],
              ['primaryColor', 'Color principal', '#FEDB71', 'text', true],
              ['stockZeroPolicy', 'Política de stock en 0', '', 'select', true],
            ].map(([key, label, placeholder, type, required]) => (
              <div key={key}>
                <label className={labelClass} htmlFor={`pf-${key}`}>{label}{required ? ' *' : ''}</label>
                {type === 'select' ? (
                  <select id={`pf-${key}`} value={form[key]} onChange={set(key)} className={inputClass}>
                    {key === 'type' && [
                      ['RESTAURANT', 'Restaurante (receta + juegos)'],
                      ['FRUVER', 'Fruver (stock directo)'],
                      ['HYBRID', 'Híbrido'],
                    ].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    {key === 'themeMode' && [
                      ['LIGHT', 'Claro'],
                      ['DARK', 'Oscuro'],
                    ].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    {key === 'stockZeroPolicy' && [
                      ['BLOCK', 'Bloquear venta'],
                      ['CLAMP_ZERO', 'Descontar hasta 0'],
                    ].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                ) : (
                  <input
                    id={`pf-${key}`}
                    type={type}
                    value={form[key]}
                    onChange={set(key)}
                    placeholder={placeholder}
                    required={required}
                    className={inputClass}
                  />
                )}
              </div>
            ))}
            <div className="md:col-span-2 flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="touch rounded-2xl bg-accent text-accentink font-bold px-6 disabled:opacity-60"
              >
                {saving ? 'Creando...' : 'Crear empresa'}
              </button>
            </div>
          </form>
        </section>

        <section className="card p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Building2 size={18} />
            <h2 className="font-extrabold">Empresas registradas ({tenants.length})</h2>
          </div>
          <div className="divide-y divide-line">
            {tenants.length === 0 && <p className="text-sm text-muted py-3">Aún no hay empresas creadas.</p>}
            {tenants.map((t) => (
              <div key={t.id} className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-bold text-sm truncate">{t.name}</div>
                  <div className="text-xs text-muted truncate">
                    {t.slug} · {t.type} · {t._count?.branches ?? 0} sucursal(es) · {t._count?.users ?? 0} usuario(s)
                  </div>
                </div>
                <span className="text-[11px] font-semibold rounded-xl bg-surface2 px-3 py-1 shrink-0">#{t.id}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
