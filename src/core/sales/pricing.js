export const roundMoney = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

/** Precio Rappi derivado: precio normal + porcentaje de aplicación del tenant (35% por defecto). */
export const calculateRappiPrice = (price, percent = 35) =>
  roundMoney(Number(price ?? 0) * (1 + Number(percent ?? 35) / 100));

export function calculateSaleTotals(items, { discountPercent = 0, taxPercentage = 0, channel = 'POS' } = {}) {
  let subtotal = 0;
  for (const item of items) {
    const unit = channel === 'RAPPI' && item.rappiPrice != null ? item.rappiPrice : item.unitPrice;
    const additionsTotal = (item.additions ?? []).reduce((sum, a) => sum + Number(a.price ?? 0), 0);
    subtotal += (Number(unit) + additionsTotal) * Number(item.quantity ?? 0);
  }
  subtotal = roundMoney(subtotal);
  const discount = roundMoney((subtotal * Number(discountPercent ?? 0)) / 100);
  const taxable = roundMoney(subtotal - discount);
  const tax = roundMoney((taxable * Number(taxPercentage ?? 0)) / 100);
  return {
    subtotal,
    discountAmount: discount,
    taxAmount: tax,
    totalAmount: roundMoney(taxable + tax),
  };
}

/**
 * Staff/employee sale discount: applies ONLY to base product price of non-exempt items.
 * Additions are never discounted. Returns the discounted total (debt to payroll).
 */
export function calculateStaffSaleTotals(items, { discountPercent = 0, channel = 'POS' } = {}) {
  let subtotal = 0;
  let discountBase = 0;
  for (const item of items) {
    const unit = channel === 'RAPPI' && item.rappiPrice != null ? item.rappiPrice : item.unitPrice;
    const qty = Number(item.quantity ?? 0);
    const additionsTotal = (item.additions ?? []).reduce((sum, a) => sum + Number(a.price ?? 0), 0);
    subtotal += (Number(unit) + additionsTotal) * qty;
    if (!item.isStaffDiscountExempt) discountBase += Number(unit) * qty;
  }
  subtotal = roundMoney(subtotal);
  const discountAmount = roundMoney((discountBase * Number(discountPercent ?? 0)) / 100);
  const totalAmount = roundMoney(Math.max(0, subtotal - discountAmount));
  return { subtotal, discountBase: roundMoney(discountBase), discountAmount, totalAmount };
}

export function calculateChange(total, cashReceived, paymentType) {
  if (paymentType !== 'CASH') return 0;
  return roundMoney(Math.max(0, Number(cashReceived ?? 0) - Number(total ?? 0)));
}

export function splitPayments(amount, method, explicitPayments = []) {
  const total = roundMoney(amount);
  if (Array.isArray(explicitPayments) && explicitPayments.length > 0) {
    const rows = explicitPayments.map((p) => ({ method: p.method, amount: roundMoney(p.amount), reference: p.reference ?? null }));
    const sum = roundMoney(rows.reduce((s, r) => s + r.amount, 0));
    if (Math.abs(sum - total) > 0.01) {
      throw Object.assign(new Error('La suma de los pagos no coincide con el total de la venta'), { status: 400 });
    }
    return rows;
  }
  if (method === 'MIXED') {
    throw Object.assign(new Error('En pagos MIXED debes enviar el desglose de pagos'), { status: 400 });
  }
  return [{ method, amount: total, reference: null }];
}
