const normalizeGroupName = (raw, emptyLabel) => {
  if (raw == null) return emptyLabel;
  if (typeof raw === 'object') {
    const nested = String(raw.name ?? '').trim();
    return nested || emptyLabel;
  }
  const value = String(raw).trim();
  return value || emptyLabel;
};

const compareEs = (a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' });

export function groupItemsByCategory(items = [], { key = 'category', emptyLabel = 'Sin categoría' } = {}) {
  if (!Array.isArray(items) || items.length === 0) return [];

  const groups = new Map();
  for (const item of items) {
    const name = normalizeGroupName(item?.[key], emptyLabel);
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(item);
  }

  return [...groups.entries()]
    .sort(([nameA], [nameB]) => {
      if (nameA === emptyLabel && nameB !== emptyLabel) return 1;
      if (nameB === emptyLabel && nameA !== emptyLabel) return -1;
      return compareEs(nameA, nameB);
    })
    .map(([name, groupItems]) => ({
      name,
      items: [...groupItems].sort((a, b) => compareEs(String(a?.name ?? ''), String(b?.name ?? ''))),
    }));
}
