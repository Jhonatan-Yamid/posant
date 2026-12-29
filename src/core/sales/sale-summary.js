import { roundMoney } from './pricing.js';

// Agrupa unidades idénticas de una venta: mismo producto, precio snapshot, adiciones y observación.
// Las variantes con adiciones u observación distintas conservan su propia línea.
// Orden: categoría (alfabético) -> nombre del producto -> precio unitario.
export function groupSaleProducts(products = []) {
  const groups = new Map();
  for (const sp of products ?? []) {
    const unitPrice = Number(sp.unitPrice ?? 0);
    const quantity = Number(sp.quantity ?? 0);
    const additions = (sp.additions ?? [])
      .map((a) => ({ name: String(a.name ?? ''), price: Number(a.price ?? 0), additionId: a.additionId ?? null }))
      .sort((a, b) => `${a.name}|${a.price}`.localeCompare(`${b.name}|${b.price}`, 'es'));
    const observation = String(sp.observation ?? '').trim();
    const additionsKey = additions.map((a) => `${a.additionId ?? ''}|${a.name}|${a.price}`).join(';');
    const key = JSON.stringify([sp.productId, unitPrice, additionsKey, observation]);
    const category = String(sp.product?.category ?? 'Desconocida');
    const productName = String(sp.product?.name ?? `Producto #${sp.productId}`);
    const additionsTotal = additions.reduce((s, a) => s + a.price, 0);

    if (!groups.has(key)) {
      groups.set(key, {
        key,
        category,
        productId: sp.productId,
        productName,
        unitPrice,
        additions,
        observation,
        quantity: 0,
        lineTotal: 0,
      });
    }
    const group = groups.get(key);
    group.quantity += quantity;
    group.lineTotal = roundMoney(group.lineTotal + (unitPrice + additionsTotal) * quantity);
  }
  return [...groups.values()].sort(
    (a, b) =>
      a.category.localeCompare(b.category, 'es') ||
      a.productName.localeCompare(b.productName, 'es') ||
      a.unitPrice - b.unitPrice
  );
}

export function groupSaleProductsByCategory(products = []) {
  const byCategory = new Map();
  for (const group of groupSaleProducts(products)) {
    if (!byCategory.has(group.category)) byCategory.set(group.category, []);
    byCategory.get(group.category).push(group);
  }
  return [...byCategory.entries()].map(([category, lines]) => ({
    category,
    lines,
    total: roundMoney(lines.reduce((s, l) => s + l.lineTotal, 0)),
    units: lines.reduce((s, l) => s + l.quantity, 0),
  }));
}
