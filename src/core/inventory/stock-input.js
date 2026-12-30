// SPEC-0010: cantidades de inventario = enteros, decimales o 0 (nunca texto ni negativos).
const DECIMAL_INPUT = /^\d+(?:[.,]\d+)?$/;

export function parseStockQuantity(raw) {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0) return { ok: false, error: 'Cantidad inválida' };
    return { ok: true, value: Math.round((raw + Number.EPSILON) * 10000) / 10000 };
  }
  if (typeof raw !== 'string') return { ok: false, error: 'Cantidad inválida' };
  const text = raw.trim();
  if (!DECIMAL_INPUT.test(text)) {
    return { ok: false, error: 'Ingrese un número entero, decimal o 0' };
  }
  const value = Number(text.replace(',', '.'));
  if (!Number.isFinite(value) || value < 0) return { ok: false, error: 'Cantidad inválida' };
  return { ok: true, value: Math.round((value + Number.EPSILON) * 10000) / 10000 };
}
