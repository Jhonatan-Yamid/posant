import { ORDER_TYPES } from './order-types.js';

export const TAKEAWAY_PREFIX = 'Para llevar';
export const MAX_TABLE_REFERENCE_LENGTH = 120;

// Normaliza el valor que se persiste en Sale.table y se imprime en comanda/ticket/WhatsApp.
// Reglas (SPEC-0008):
// - Sin mesas habilitadas o DELIVERY: cadena vacía.
// - TAKEAWAY: prefijo "Para llevar" + texto libre opcional (sin duplicar prefijo).
// - DINE_IN / MIXED: número o referencia obligatoria.
export function normalizeTableReference({ orderType = ORDER_TYPES[0], table = '', usesTables = true } = {}) {
  if (!usesTables || orderType === 'DELIVERY') return { value: '', error: null };
  const raw = String(table ?? '').trim().replace(/\s+/g, ' ');

  if (orderType === 'TAKEAWAY') {
    const hasPrefix = raw.toLowerCase().startsWith(TAKEAWAY_PREFIX.toLowerCase());
    const extra = hasPrefix ? raw.slice(TAKEAWAY_PREFIX.length).trim() : raw;
    const value = extra ? `${TAKEAWAY_PREFIX} ${extra}` : TAKEAWAY_PREFIX;
    return value.length <= MAX_TABLE_REFERENCE_LENGTH
      ? { value, error: null }
      : { value, error: `La referencia no puede superar ${MAX_TABLE_REFERENCE_LENGTH} caracteres` };
  }

  if (!raw) return { value: '', error: 'El número de mesa es obligatorio' };
  if (raw.length > MAX_TABLE_REFERENCE_LENGTH) {
    return { value: raw, error: `El número de mesa no puede superar ${MAX_TABLE_REFERENCE_LENGTH} caracteres` };
  }
  return { value: raw, error: null };
}

export function tableInputValue({ orderType = ORDER_TYPES[0], table = '' } = {}) {
  if (orderType !== 'TAKEAWAY') return String(table ?? '');
  const raw = String(table ?? '').trim();
  return raw.toLowerCase().startsWith(TAKEAWAY_PREFIX.toLowerCase())
    ? raw.slice(TAKEAWAY_PREFIX.length).trim()
    : raw;
}

export function formatTableLine(table) {
  const value = String(table ?? '').trim();
  if (!value) return '';
  if (value.toLowerCase().startsWith(TAKEAWAY_PREFIX.toLowerCase())) return value;
  return `Mesa: ${value}`;
}
