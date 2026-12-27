'use client';

import { useState } from 'react';
import { signIn } from 'next-auth/react';
import { useRouter } from 'next/navigation';

export default function LoginPage() {
  const router = useRouter();
  const [form, setForm] = useState({ tenantSlug: '', identifier: '', password: '', platformSecret: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    const res = await signIn('credentials', { ...form, redirect: false });
    if (res?.error) {
      setLoading(false);
      setError('Credenciales o empresa inválidas');
      return;
    }
    const sessionRes = await fetch('/api/auth/session');
    const session = await sessionRes.json();
    setLoading(false);
    if (session?.user?.role === 'SUPERADMIN') {
      router.push('/platform');
    } else {
      router.push('/pos');
    }
    router.refresh();
  };

  return (
    <main className="min-h-dvh flex items-center justify-center p-4 bg-bg">
      <div className="w-full max-w-sm card p-6 space-y-6">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-accent text-accentink flex items-center justify-center font-black text-2xl">P</div>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight">POSANT</h1>
            <p className="text-xs text-muted">Ingreso por empresa</p>
          </div>
        </div>

        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-muted mb-1.5" htmlFor="login-slug">Empresa (slug)</label>
            <input
              id="login-slug"
              type="text"
              value={form.tenantSlug}
              onChange={(e) => setForm((f) => ({ ...f, tenantSlug: e.target.value }))}
              placeholder="ej. hierba-mala"
              className="w-full rounded-2xl bg-surface2 border border-line px-4 py-3 text-sm outline-none"
            />
            {!form.tenantSlug.trim() && (
              <p className="text-[11px] text-muted mt-1">Dejar vacío solo para ingreso de superadministrador.</p>
            )}
          </div>
          {[
            ['identifier', 'Correo o usuario', 'admin@empresa.com'],
            ['password', 'Contraseña', '••••••••'],
          ].map(([key, label, placeholder]) => (
            <div key={key}>
              <label className="block text-xs font-semibold text-muted mb-1.5" htmlFor={`login-${key}`}>{label}</label>
              <input
                id={`login-${key}`}
                type={key === 'password' ? 'password' : 'text'}
                value={form[key]}
                onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
                placeholder={placeholder}
                autoComplete={key === 'password' ? 'current-password' : 'username'}
                className="w-full rounded-2xl bg-surface2 border border-line px-4 py-3 text-sm outline-none"
                required
              />
            </div>
          ))}
          {!form.tenantSlug.trim() && (
            <div>
              <label className="block text-xs font-semibold text-muted mb-1.5" htmlFor="login-secret">
                Secreto de plataforma (solo si está configurado)
              </label>
              <input
                id="login-secret"
                type="password"
                value={form.platformSecret}
                onChange={(e) => setForm((f) => ({ ...f, platformSecret: e.target.value }))}
                placeholder="Opcional"
                className="w-full rounded-2xl bg-surface2 border border-line px-4 py-3 text-sm outline-none"
              />
            </div>
          )}
          {error && <p className="text-xs text-danger font-medium">{error}</p>}
          <button
            type="submit"
            disabled={loading}
            className="touch w-full rounded-2xl bg-accent text-accentink font-bold disabled:opacity-60"
          >
            {loading ? 'Ingresando...' : 'Ingresar'}
          </button>
        </form>
      </div>
    </main>
  );
}
