import { roundMoney } from './pricing.js';

// Formato visual con puntos de miles para inputs de dinero; el valor enviado a la API es Number puro.
export function formatThousands(value) {
  const digits = String(value ?? '').replace(/[^\d]/g, '');
  return digits ? Number(digits).toLocaleString('es-CO') : '';
}

export function parseThousands(value) {
  const digits = String(value ?? '').replace(/[^\d]/g, '');
  return digits ? Number(digits) : 0;
}

// Faltante inferido en pago mixto al editar efectivo, respetando el datáfono ya escrito.
export function autofillTransfer({ total, cash, card }) {
  return roundMoney(Math.max(0, Number(total ?? 0) - Number(cash ?? 0) - Number(card ?? 0)));
}
