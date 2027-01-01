'use client';

import { useMemo, useState } from 'react';
import { BookOpen, ChevronDown, ChevronLeft, ChevronRight, Pencil, Trash2, Search, Plus, Clipboard, X } from 'lucide-react';
import { extractAccountDigits } from '@/core/providers/account-number';
import { groupItemsByCategory } from '@/core/catalog/group-by-category';

const formatValue = (column, row) => {
  const raw = row[column.key];
  if (raw == null || raw === '') return '—';
  if (column.type === 'currency') return `$${Number(raw).toLocaleString('es-CO')}`;
  if (column.type === 'number') return Number(raw).toLocaleString('es-CO');
  if (column.type === 'date') return new Date(raw).toLocaleString('es-CO');
  if (typeof raw === 'boolean') return raw ? 'Sí' : 'No';
  if (typeof raw === 'object') return raw.name ?? raw.username ?? '—';
  return String(raw);
};

export default function GenericDataTable({
  entity,
  items = [],
  total = 0,
  page = 1,
  limit = 25,
  q = '',
  onSearch,
  onPage,
  onCreate,
  onEdit,
  onDelete,
  canCreate = true,
  canEdit = true,
  canDelete = true,
  filters,
  onFilterChange,
  extra,
  onRowClick,
}) {
  const [copyNotice, setCopyNotice] = useState('');
  const [recipeRow, setRecipeRow] = useState(null);
  const [openGroups, setOpenGroups] = useState(() => new Set());
  const pageCount = Math.max(1, Math.ceil(total / limit));
  const columns = entity.columns ?? [];
  const primary = columns.find((c) => c.primary) ?? columns[0];
  const secondary = columns.find((c) => !c.primary && !c.badge) ?? columns[1];
  const badges = columns.filter((c) => c.badge);
  const copyAction = entity.copyAction ?? null;
  const groupBy = entity.groupBy ?? null;
  const isSearching = String(q ?? '').trim().length > 0;

  const groupedSections = useMemo(
    () => (groupBy ? groupItemsByCategory(items, groupBy) : []),
    [groupBy, items]
  );

  const toggleGroup = (name) => {
    setOpenGroups((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const expandAll = () => setOpenGroups(new Set(groupedSections.map((g) => g.name)));
  const collapseAll = () => setOpenGroups(new Set());

  const renderMobileCards = (rows) => (
    <div className="grid gap-3 md:hidden">
      {rows.map((row) => (
        <div
          key={row.id}
          onClick={() => onRowClick?.(row)}
          className={`card p-4 flex items-center gap-3 min-w-0 ${onRowClick ? 'cursor-pointer' : ''}`}
        >
          <div className="min-w-0 flex-1">
            <div className="font-bold text-sm truncate">{formatValue(primary, row)}</div>
            <div className="text-xs text-muted truncate mt-0.5">
              {secondary ? formatValue(secondary, row) : ''}
              {badges.length > 0 && (
                <span className="ml-2 inline-flex gap-1">
                  {badges.map((b) => (
                    <span key={b.key} className="px-2 py-0.5 rounded-lg bg-surface2 text-ink text-[11px]">
                      {formatValue(b, row)}
                    </span>
                  ))}
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2 text-xs text-muted">
              {columns.filter((c) => ![primary?.key, secondary?.key, ...badges.map((b) => b.key)].includes(c.key)).slice(0, 3).map((c) => (
                <span key={c.key}>{c.label}: <b className="text-ink">{formatValue(c, row)}</b></span>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-1">
            {copyAction && extractAccountDigits(row[copyAction.field]) && (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); copyRowValue(row); }}
                className="touch rounded-xl hover:bg-surface2"
                aria-label="Copiar número de cuenta"
                title="Copiar número de cuenta (solo dígitos)"
              >
                <Clipboard size={17} />
              </button>
            )}
            {entity.showRecipe && (
              <button type="button" onClick={(e) => { e.stopPropagation(); setRecipeRow(row); }} className="touch rounded-xl hover:bg-surface2" aria-label="Ver receta" title="Ver receta">
                <BookOpen size={17} />
              </button>
            )}
            {canEdit && onEdit && (
              <button type="button" onClick={(e) => { e.stopPropagation(); onEdit(row); }} className="touch rounded-xl hover:bg-surface2" aria-label="Editar">
                <Pencil size={17} />
              </button>
            )}
            {canDelete && onDelete && (
              <button type="button" onClick={(e) => { e.stopPropagation(); onDelete(row); }} className="touch rounded-xl hover:bg-surface2 text-danger" aria-label={entity.deleteLabel ?? 'Eliminar'} title={entity.deleteLabel ?? 'Eliminar'}>
                <Trash2 size={17} />
              </button>
            )}
            <ChevronRight size={16} className="text-muted" />
          </div>
        </div>
      ))}
    </div>
  );

  const renderDesktopTable = (rows) => (
    <div className="hidden md:block card overflow-hidden">
      <table className="w-full text-sm">
        <thead className="bg-surface2 text-muted text-left text-xs uppercase tracking-wider">
          <tr>
            {columns.map((c) => (
              <th key={c.key} className="px-4 py-3 font-semibold">{c.label}</th>
            ))}
            {(canEdit || canDelete) && <th className="px-4 py-3 text-right">Acciones</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((row) => (
            <tr key={row.id} onClick={() => onRowClick?.(row)} className={`hover:bg-surface2/60 ${onRowClick ? 'cursor-pointer' : ''}`}>
              {columns.map((c) => (
                <td key={c.key} className="px-4 py-3">
                  {c.badge ? (
                    <span className="px-2 py-1 rounded-lg bg-surface2 text-xs font-medium">{formatValue(c, row)}</span>
                  ) : (
                    <span className={c.primary ? 'font-semibold' : ''}>{formatValue(c, row)}</span>
                  )}
                </td>
              ))}
              {(canEdit || canDelete) && (
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  {copyAction && extractAccountDigits(row[copyAction.field]) && (
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); copyRowValue(row); }}
                      className="touch rounded-xl px-2 hover:bg-surface2"
                      aria-label="Copiar número de cuenta"
                      title="Copiar número de cuenta (solo dígitos)"
                    >
                      <Clipboard size={16} />
                    </button>
                  )}
                  {entity.showRecipe && (
                    <button type="button" onClick={(e) => { e.stopPropagation(); setRecipeRow(row); }} className="touch rounded-xl px-2 hover:bg-surface2" aria-label="Ver receta" title="Ver receta">
                      <BookOpen size={16} />
                    </button>
                  )}
                  {canEdit && onEdit && (
                    <button type="button" onClick={(e) => { e.stopPropagation(); onEdit(row); }} className="touch rounded-xl px-2 hover:bg-surface2" aria-label="Editar">
                      <Pencil size={16} />
                    </button>
                  )}
                  {canDelete && onDelete && (
                    <button type="button" onClick={(e) => { e.stopPropagation(); onDelete(row); }} className="touch rounded-xl px-2 text-danger hover:bg-surface2" aria-label={entity.deleteLabel ?? 'Eliminar'} title={entity.deleteLabel ?? 'Eliminar'}>
                      <Trash2 size={16} />
                    </button>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  const copyRowValue = async (row) => {
    const raw = row[copyAction.field];
    const value = copyAction.digitsOnly ? extractAccountDigits(raw) : String(raw ?? '');
    if (!value) {
      setCopyNotice('Sin número de cuenta');
      return;
    }
    const legacyCopy = () => {
      // Acceso por LAN/HTTP o permiso denegado: navigator.clipboard no está disponible.
      const helper = document.createElement('textarea');
      helper.value = value;
      helper.style.position = 'fixed';
      helper.style.opacity = '0';
      document.body.appendChild(helper);
      helper.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } finally { document.body.removeChild(helper); }
      if (!ok) throw new Error('copy failed');
    };
    try {
      if (navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(value);
        } catch {
          legacyCopy();
        }
      } else {
        legacyCopy();
      }
      setCopyNotice('Cuenta copiada');
    } catch {
      setCopyNotice('No se pudo copiar la cuenta');
    }
    window.setTimeout(() => setCopyNotice(''), 2500);
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">{entity.title}</h1>
          <p className="text-xs text-muted">{total} registros</p>
        </div>
        {canCreate && onCreate && (
          <button
            type="button"
            onClick={onCreate}
            className="touch px-5 rounded-2xl bg-accent text-accentink font-bold flex items-center gap-2 shadow-sm"
          >
            <Plus size={18} /> Nuevo {entity.singular}
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="pill flex items-center gap-2 px-4 flex-1 min-w-[200px]">
          <Search size={17} className="text-muted" />
          <input
            value={q}
            onChange={(e) => onSearch?.(e.target.value)}
            placeholder={`Buscar ${entity.title.toLowerCase()}...`}
            className="bg-transparent outline-none py-3 w-full text-sm"
          />
        </div>
        {filters?.map((f) => (
          <select
            key={f.key}
            value={f.value ?? ''}
            onChange={(e) => onFilterChange?.(f.key, e.target.value)}
            className="pill touch px-4 text-sm"
          >
            {f.options.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        ))}
      </div>

      {extra}
      {copyNotice && <p className="text-xs font-semibold text-ok" role="status">{copyNotice}</p>}

      {items.length === 0 ? (
        <div className="card p-8 text-center text-sm text-muted">No hay {entity.title.toLowerCase()} para mostrar.</div>
      ) : groupBy ? (
        <div className="space-y-3">
          {groupedSections.length > 1 && (
            <div className="flex items-center justify-between gap-2 px-1 text-xs text-muted">
              <span>{groupedSections.length} categorías</span>
              <div className="flex items-center gap-3">
                <button type="button" onClick={expandAll} className="font-semibold hover:text-ink underline-offset-2 hover:underline">
                  Expandir todo
                </button>
                <button type="button" onClick={collapseAll} className="font-semibold hover:text-ink underline-offset-2 hover:underline">
                  Contraer todo
                </button>
              </div>
            </div>
          )}
          {groupedSections.map((group) => {
            const isOpen = isSearching || openGroups.has(group.name);
            return (
              <div key={group.name} className="card overflow-hidden">
                <button
                  type="button"
                  onClick={() => toggleGroup(group.name)}
                  aria-expanded={isOpen}
                  className="touch w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-surface2/60"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    {isOpen ? <ChevronDown size={18} className="shrink-0 text-muted" /> : <ChevronRight size={18} className="shrink-0 text-muted" />}
                    <span className="font-extrabold text-sm truncate">{group.name}</span>
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-surface2 text-xs font-bold text-ink shrink-0">
                    {group.items.length}
                  </span>
                </button>
                {isOpen && (
                  <div className="border-t border-line p-3 md:p-0">
                    {renderMobileCards(group.items)}
                    {renderDesktopTable(group.items)}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <>
          {renderMobileCards(items)}
          {renderDesktopTable(items)}

          <div className="flex items-center justify-between gap-3 px-1">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => onPage?.(page - 1)}
              className="touch px-4 rounded-2xl bg-surface border border-line disabled:opacity-40 flex items-center gap-1 text-sm"
            >
              <ChevronLeft size={16} /> Anterior
            </button>
            <span className="text-xs text-muted">Página {page} de {pageCount}</span>
            <button
              type="button"
              disabled={page >= pageCount}
              onClick={() => onPage?.(page + 1)}
              className="touch px-4 rounded-2xl bg-surface border border-line disabled:opacity-40 flex items-center gap-1 text-sm"
            >
              Siguiente <ChevronRight size={16} />
            </button>
          </div>
        </>
      )}

      {recipeRow && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setRecipeRow(null)}>
          <div className="card w-full max-w-lg max-h-[85dvh] overflow-y-auto p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-extrabold">Receta: {recipeRow.name}</h2>
                <p className="text-xs text-muted">{recipeRow.category ?? ''}</p>
              </div>
              <button type="button" onClick={() => setRecipeRow(null)} aria-label="Cerrar" className="touch rounded-xl flex items-center justify-center shrink-0 hover:bg-surface2">
                <X size={20} />
              </button>
            </div>
            <div>
              <div className="text-xs font-bold text-muted mb-1">Preparación</div>
              <div className="text-sm whitespace-pre-wrap bg-surface2 rounded-2xl p-4">
                {recipeRow.preparationRecipe || 'Sin receta escrita.'}
              </div>
            </div>
            <div>
              <div className="text-xs font-bold text-muted mb-1">Ingredientes de la receta estructurada</div>
              {recipeRow.ingredients?.length ? (
                <ul className="text-sm space-y-1">
                  {recipeRow.ingredients.map((pi) => (
                    <li key={pi.id} className="flex justify-between gap-2 bg-surface2 rounded-xl px-3 py-2">
                      <span>{pi.ingredient?.name ?? `Ingrediente #${pi.ingredientId}`}</span>
                      <b>{pi.quantity} {pi.ingredient?.typeUnity ?? ''}</b>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted">Sin ingredientes estructurados: se descuenta stock directo del producto.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
