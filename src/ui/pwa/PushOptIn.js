'use client';

import { useCallback, useEffect, useState } from 'react';
import { Bell, BellOff } from 'lucide-react';
import { urlBase64ToUint8Array } from '@/lib/vapid-key';

export default function PushOptIn() {
  const [supported, setSupported] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      return;
    }
    Promise.resolve().then(async () => {
      setSupported(true);
      const reg = await navigator.serviceWorker.getRegistration('/sw.js');
      const sub = await reg?.pushManager?.getSubscription();
      setEnabled(Boolean(sub) && Notification.permission === 'granted');
    }).catch(() => {});
  }, []);

  const toggle = useCallback(async () => {
    setBusy(true);
    setMessage('');
    try {
      if (enabled) {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (sub) {
          await fetch('/api/push/subscribe', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ endpoint: sub.endpoint }),
          });
          await sub.unsubscribe();
        }
        setEnabled(false);
        setMessage('Notificaciones desactivadas en este dispositivo');
      } else {
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') {
          setMessage('Permiso de notificaciones denegado en el navegador');
          return;
        }
        const keyRes = await fetch('/api/push/vapid-public-key').then((r) => r.json());
        if (!keyRes.publicKey) throw new Error('Notificaciones push no configuradas en el servidor');
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(keyRes.publicKey),
        });
        const json = sub.toJSON();
        const res = await fetch('/api/push/subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(json),
        });
        if (!res.ok) throw new Error('No se pudo registrar este dispositivo');
        setEnabled(true);
        setMessage('Notificaciones activadas en este dispositivo');
      }
    } catch (e) {
      setMessage(e.message || 'No se pudo cambiar el estado de notificaciones');
    } finally {
      setBusy(false);
    }
  }, [enabled]);

  if (!supported) return null;

  return (
    <div className="relative flex items-center">
      <button
        type="button"
        onClick={toggle}
        disabled={busy}
        aria-label={enabled ? 'Desactivar notificaciones push' : 'Activar notificaciones push'}
        title={enabled ? 'Notificaciones activas en este dispositivo' : 'Activar notificaciones push'}
        className={`touch rounded-2xl px-3 border flex items-center gap-1.5 text-xs font-bold ${
          enabled ? 'bg-accent text-accentink border-accent' : 'bg-surface border-line text-muted'
        }`}
      >
        {enabled ? <Bell size={17} /> : <BellOff size={17} />}
        <span className="hidden md:inline">{enabled ? 'Alertas activas' : 'Activar alertas'}</span>
      </button>
      {message && (
        <span role="status" className="absolute right-0 top-full mt-1 z-30 pill px-3 py-1.5 text-[11px] whitespace-nowrap shadow-lg">
          {message}
        </span>
      )}
    </div>
  );
}
