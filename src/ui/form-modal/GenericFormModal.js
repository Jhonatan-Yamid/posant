'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { X, Plus, Trash2, Search } from 'lucide-react';
import IngredientSearchSelect from '@/ui/form-modal/IngredientSearchSelect';

function SearchableSelect({ field, value, onChange, options }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const list = Array.isArray(options) ? options : [];
  const selected = list.find((o) => String(o.value) === String(value ?? ''));
  const term = query.trim().toLowerCase();
  const filtered = term ? list.filter((o) => String(o.label).toLowerCase().includes(term)) : list;

  return (
    <div
      className="relative"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}
    >
      <label className="block text-xs font-semibold text-muted mb-1.5" htmlFor={`f-${field.name}`}>
        {field.label}{field.required ? ' *' : ''}
      </label>
      <div className="pill flex items-center gap-2 px-3">
        <Search size={15} className="text-muted shrink-0" />
        <input
          id={`f-${field.name}`}
          type="text"
          autoComplete="off"
          value={open ? query : selected?.label ?? ''}
          placeholder={selected?.label ?? `Buscar ${field.label.toLowerCase()}...`}
          onFocus={() => { setOpen(true); setQuery(''); }}
          onChange={(e) => { setOpen(true); setQuery(e.target.value); }}
          className="bg-transparent outline-none py-3 w-full text-sm"
        />
      </div>
      {open && (
        <div className="absolute z-40 left-0 right-0 mt-1 max-h-52 overflow-y-auto rounded-2xl bg-surface border border-line shadow-lg p-1">
          <button
            type="button"
            onClick={() => { onChange(null); setOpen(false); setQuery(''); }}
            className="w-full text-left px-3 py-2.5 rounded-xl text-xs text-muted hover:bg-surface2"
          >
            — Seleccionar —
          </button>
          {filtered.map((o) => (
            <button
              key={o.value}
              type="button"
              onClick={() => { onChange(o.value); setOpen(false); setQuery(''); }}
              className={`w-full text-left px-3 py-2.5 rounded-xl text-sm ${String(o.value) === String(value) ? 'bg-accent/30 font-bold' : 'hover:bg-surface2'}`}
            >
              {o.label}
            </button>
          ))}
          {filtered.length === 0 && <p className="px-3 py-2 text-xs text-muted">Sin coincidencias</p>}
        </div>
      )}
    </div>
  );
}

function Field({ field, register, setValue, watch, errors, options }) {
  const err = errors[field.name];
  const choices = Array.isArray(options) ? options : [];
  const common = `w-full rounded-2xl bg-surface2 border border-line px-4 py-3 text-sm outline-none`;
  const label = (
    <label className="block text-xs font-semibold text-muted mb-1.5" htmlFor={`f-${field.name}`}>
      {field.label}{field.required ? ' *' : ''}
    </label>
  );

  if (field.type === 'searchSelect') {
    return (
      <div>
        <SearchableSelect
          field={field}
          value={watch(field.name)}
          onChange={(v) => setValue(field.name, v, { shouldValidate: true, shouldDirty: true })}
          options={options}
        />
        {err && <p className="text-xs text-danger mt-1">{err.message}</p>}
      </div>
    );
  }
  if (field.type === 'boolean') {
    return (
      <label className="flex items-center gap-3 touch cursor-pointer">
        <input type="checkbox" {...register(field.name)} className="w-5 h-5 accent-accent" />
        <span className="text-sm font-medium">{field.label}</span>
      </label>
    );
  }
  if (field.type === 'select') {
    return (
      <div>
        {label}
        <select id={`f-${field.name}`} {...register(field.name, { setValueAs: (v) => (v === '' ? null : /^\d+$/.test(v) ? Number(v) : v) })} className={common}>
          <option value="">— Seleccionar —</option>
          {choices.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        {err && <p className="text-xs text-danger mt-1">{err.message}</p>}
      </div>
    );
  }
  if (field.type === 'textarea') {
    return (
      <div>
        {label}
        <textarea id={`f-${field.name}`} rows={3} {...register(field.name)} className={common} />
        {err && <p className="text-xs text-danger mt-1">{err.message}</p>}
      </div>
    );
  }
  return (
    <div>
      {label}
      <input
        id={`f-${field.name}`}
        type={field.type === 'number' ? 'number' : field.type}
        step={field.step}
        {...register(field.name, {
          setValueAs: (v) => {
            if (v === '' || v == null) return field.type === 'number' ? 0 : null;
            return field.type === 'number' ? Number(v) : v;
          },
        })}
        className={common}
      />
      {err && <p className="text-xs text-danger mt-1">{err.message}</p>}
    </div>
  );
}

export default function GenericFormModal({
  open,
  entity,
  initial = null,
  options = {},
  onSubmit,
  onClose,
  saving = false,
  extraPanel = null,
}) {
  const [error, setError] = useState('');
  const [recipe, setRecipe] = useState(
    () => initial?.ingredients?.map((pi) => ({
      ingredientId: pi.ingredientId,
      quantity: pi.quantity,
      label: pi.ingredient ? `${pi.ingredient.name} (${pi.ingredient.stock} ${pi.ingredient.typeUnity})` : '',
    })) ?? []
  );
  const schema = extraPanel?.schema ?? entity.schema;
  const selectedRecipe = recipe.filter((r) => r.ingredientId);
  const hasDirectStock = watch('hasDirectStock') === true;
  const hideStock = Boolean(extraPanel?.enabled && (selectedRecipe.length > 0 || !hasDirectStock));

  const defaults = {};
  for (const f of entity.fields ?? []) {
    defaults[f.name] = initial?.[f.name] ?? f.default ?? (f.type === 'number' ? 0 : f.type === 'boolean' ? false : '');
  }

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm({ resolver: zodResolver(schema), defaultValues: defaults });

  if (!open) return null;

  const submit = async (values) => {
    setError('');
    try {
      const payload = { ...values };
      if (extraPanel?.enabled) payload.ingredients = selectedRecipe.map(({ ingredientId, quantity }) => ({ ingredientId, quantity }));
      if (hideStock) {
        payload.stock = 0;
        payload.minStock = 0;
        payload.inventoryCategoryId = null;
        payload.typeUnity = null;
      }
      await onSubmit(payload, initial);
    } catch (e) {
      setError(e.message ?? 'No se pudo guardar');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end md:items-center justify-center p-0 md:p-4">
      <div className="bg-surface border border-line w-full md:max-w-lg max-h-[92dvh] rounded-t-3xl md:rounded-3xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-line">
          <h2 className="font-extrabold text-lg">
            {initial ? `Editar ${entity.singular}` : `Nuevo ${entity.singular}`}
          </h2>
          <button type="button" onClick={onClose} className="touch rounded-xl flex items-center justify-center shrink-0 hover:bg-surface2" aria-label="Cerrar">
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit(submit)} className="flex flex-col flex-1 min-h-0">
          <div className="p-5 space-y-4 overflow-y-auto flex-1">
            {(entity.fields ?? [])
              .filter((f) => !(hideStock && ['stock', 'minStock', 'inventoryCategoryId', 'typeUnity'].includes(f.name)))
              .map((f) => (
                <Field
                  key={f.name}
                  field={f}
                  register={register}
                  setValue={setValue}
                  watch={watch}
                  errors={errors}
                  options={options[f.name]}
                />
              ))}

            {extraPanel?.enabled && (
              <div className="rounded-2xl bg-surface2 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold">{extraPanel.label ?? 'Receta / Ingredientes'}</span>
                  <button
                    type="button"
                    className="touch px-3 rounded-xl bg-accent text-accentink text-xs font-bold flex items-center gap-1"
                    onClick={() => setRecipe((r) => [...r, { ingredientId: null, label: '', quantity: 1 }])}
                  >
                    <Plus size={14} /> Agregar
                  </button>
                </div>
                {extraPanel?.enabled && selectedRecipe.length > 0 && (
                  <p className="text-xs text-muted">
                    Con receta el stock se controla por los ingredientes; no se captura stock propio del producto.
                  </p>
                )}
                {extraPanel?.enabled && selectedRecipe.length === 0 && !hasDirectStock && (
                  <p className="text-xs text-muted">
                    Sin receta y sin stock directo: producto de control interno; no se captura stock ni categoría de inventario.
                  </p>
                )}
                {extraPanel?.enabled && selectedRecipe.length === 0 && hasDirectStock && (
                  <p className="text-xs text-muted">
                    Con stock directo: se descuenta el stock propio del producto y se organiza por categoría de inventario.
                  </p>
                )}
                {recipe.map((row, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <IngredientSearchSelect
                      value={row.ingredientId}
                      label={row.label ?? ''}
                      endpoint="/api/ingredients/search"
                      onChange={(ingredientId, label) =>
                        setRecipe((r) => r.map((x, i) => (i === idx ? { ...x, ingredientId, label } : x)))
                      }
                    />
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={row.quantity}
                      onChange={(e) =>
                        setRecipe((r) => r.map((x, i) => (i === idx ? { ...x, quantity: Number(e.target.value) } : x)))
                      }
                      className="w-20 shrink-0 rounded-xl bg-surface border border-line px-2 py-2 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setRecipe((r) => r.filter((_, i) => i !== idx))}
                      className="touch rounded-xl text-danger shrink-0"
                      aria-label="Quitar ingrediente"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {error && <div className="rounded-2xl bg-danger/10 text-danger text-xs p-3">{error}</div>}
          </div>

          <div className="p-4 border-t border-line flex gap-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <button type="button" onClick={onClose} className="touch flex-1 rounded-2xl bg-surface2 font-semibold">
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="touch flex-1 rounded-2xl bg-accent text-accentink font-bold disabled:opacity-60"
            >
              {saving ? 'Guardando...' : 'Guardar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
