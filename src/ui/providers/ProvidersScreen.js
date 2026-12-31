'use client';

import { useCallback, useEffect, useState } from 'react';
import { X, Plus, Trash2, Paperclip, ImagePlus } from 'lucide-react';
import Link from 'next/link';
import { getEntity } from '@/config/entities';
import { compressReceiptImage } from '@/lib/receipt-image';
import EntityManager from '@/ui/EntityManager';

const EMPTY_MOVEMENT = { type: 'INVOICE', amount: '', description: '', image: null };

export default function ProvidersScreen() {
  const [detail, setDetail] = useState(null);
  const [movement, setMovement] = useState(EMPTY_MOVEMENT);
  const [imageError, setImageError] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  const loadDetail = useCallback(async (id) => {
    const r = await fetch(`/api/providers/${id}/detail`);
    if (r.ok) setDetail((await r.json()).item);
  }, []);

  const pickImage = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImageError('');
    try {
      const dataUrl = await compressReceiptImage(file);
      setMovement((m) => ({ ...m, image: dataUrl }));
    } catch (err) {
      setImageError(err.message);
    }
  };

  const submitMovement = async (e) => {
    e.preventDefault();
    setSaving(true);
    setNotice('');
    try {
      const res = await fetch('/api/providers/movements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          providerId: detail.id,
          type: movement.type,
          amount: Number(movement.amount),
          description: movement.description || null,
          image: movement.image,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message ?? 'Error');
      setMovement(EMPTY_MOVEMENT);
      await loadDetail(detail.id);
    } catch (err) {
      setNotice(err.message);
    } finally {
      setSaving(false);
    }
  };

  const deleteMovement = async (id) => {
    if (!window.confirm('¿Eliminar movimiento?')) return;
    await fetch(`/api/providers/movements/${id}`, { method: 'DELETE' });
    loadDetail(detail.id);
  };

  return (
    <>
      <EntityManager
        entity={getEntity('providers')}
        permissions={getEntity('providers').permissions}
        extra={
          <p className="text-xs text-muted">Toque un proveedor para ver saldo, insumos y facturas/pagos; use el ícono de portapapeles para copiar su cuenta.</p>
        }
        onRowClick={(row) => loadDetail(row.id)}
      />
      {notice && <p className="text-xs text-danger mt-2">{notice}</p>}

      {detail && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-end md:items-center justify-center p-0 md:p-4">
          <div className="bg-surface border border-line w-full md:max-w-lg max-h-[92dvh] rounded-t-3xl md:rounded-3xl flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-line">
              <div>
                <h2 className="font-extrabold">{detail.name}</h2>
                <p className="text-xs text-muted">{detail.accountNumber} · {detail.phone ?? '—'}</p>
              </div>
              <button type="button" onClick={() => setDetail(null)} className="touch rounded-xl flex items-center justify-center shrink-0 hover:bg-surface2" aria-label="Cerrar"><X size={20} /></button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              <div className="rounded-2xl bg-accent/30 p-4 flex items-center justify-between">
                <span className="text-sm font-bold">Saldo actual</span>
                <span className="text-2xl font-extrabold">${Number(detail.balance).toLocaleString('es-CO')}</span>
              </div>

              <div>
                <h3 className="text-xs font-bold text-muted uppercase mb-2">Productos / insumos asociados</h3>
                <div className="flex flex-wrap gap-1.5">
                  {detail.ingredients.map((i) => (
                    <span key={i.id} className="px-2.5 py-1 rounded-xl bg-surface2 text-xs">
                      {i.name} · {i.category?.name ?? 'Sin categoría'} · {i.stock} {i.typeUnity}
                    </span>
                  ))}
                  {detail.ingredients.length === 0 && <span className="text-xs text-muted">Sin productos asociados</span>}
                </div>
              </div>

              <form onSubmit={submitMovement} className="rounded-2xl bg-surface2 p-4 space-y-2">
                <div className="text-xs font-bold">Registrar INVOICE / PAYMENT</div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={movement.type}
                    onChange={(e) => setMovement((m) => ({ ...m, type: e.target.value }))}
                    className="w-full sm:w-auto min-w-0 rounded-xl bg-surface border border-line px-3 py-2 text-xs"
                  >
                    <option value="INVOICE">Factura</option>
                    <option value="PAYMENT">Pago</option>
                  </select>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={movement.amount}
                    onChange={(e) => setMovement((m) => ({ ...m, amount: e.target.value }))}
                    placeholder="Monto"
                    className="flex-1 min-w-0 w-full rounded-xl bg-surface border border-line px-3 py-2 text-xs"
                    required
                  />
                </div>
                <div className="flex gap-2">
                  <input
                    value={movement.description}
                    onChange={(e) => setMovement((m) => ({ ...m, description: e.target.value }))}
                    placeholder="Descripción / factura"
                    className="flex-1 min-w-0 rounded-xl bg-surface border border-line px-3 py-2 text-xs"
                  />
                  <button type="submit" disabled={saving} className="touch shrink-0 px-4 rounded-xl bg-accent text-accentink font-bold flex items-center gap-1 text-xs disabled:opacity-50">
                    <Plus size={14} /> {saving ? 'Guardando...' : 'Agregar'}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <label className="touch px-3 rounded-xl bg-surface border border-line text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
                    <ImagePlus size={15} /> {movement.image ? 'Cambiar comprobante' : 'Adjuntar comprobante'}
                    <input type="file" accept="image/*" onChange={pickImage} className="hidden" />
                  </label>
                  {movement.image && (
                    <button
                      type="button"
                      onClick={() => setMovement((m) => ({ ...m, image: null }))}
                      className="touch px-3 rounded-xl text-danger text-xs font-semibold"
                    >
                      Quitar
                    </button>
                  )}
                </div>
                {movement.image && (
                  <div className="rounded-xl border border-line overflow-hidden bg-surface w-fit max-w-full">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={movement.image} alt="Vista previa del comprobante" className="max-h-36 max-w-full object-contain" />
                  </div>
                )}
                {imageError && <p className="text-xs text-danger">{imageError}</p>}
                {!detail.cloudinaryConfigured && (
                  <p className="text-[11px] text-muted">
                    Para adjuntar comprobantes, configure Cloudinary en{' '}
                    <Link href="/settings" className="underline font-semibold">Configuración</Link>.
                  </p>
                )}
              </form>

              <div>
                <h3 className="text-xs font-bold text-muted uppercase mb-2">Historial</h3>
                <div className="divide-y divide-line rounded-2xl border border-line overflow-hidden">
                  {detail.movements.map((m) => (
                    <div key={m.id} className="p-3 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-bold">{m.type} · {m.description ?? '—'}</div>
                        <div className="text-muted">{new Date(m.createdAt).toLocaleDateString('es-CO')}</div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className={m.type === 'INVOICE' ? 'text-ink font-bold' : 'text-ok font-bold'}>
                          {m.type === 'INVOICE' ? '+' : '-'}${Number(m.amount).toLocaleString('es-CO')}
                        </span>
                        {m.hasImage && (
                          <a
                            href={`/api/providers/movements/${m.id}/image`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="touch rounded-lg flex items-center gap-1 px-1.5"
                            aria-label="Ver comprobante"
                            title="Ver comprobante"
                          >
                            <Paperclip size={15} />
                          </a>
                        )}
                        <button type="button" onClick={() => deleteMovement(m.id)} className="touch rounded-lg text-danger" aria-label="Eliminar">
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                  {detail.movements.length === 0 && <p className="p-4 text-xs text-muted text-center">Sin movimientos</p>}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
