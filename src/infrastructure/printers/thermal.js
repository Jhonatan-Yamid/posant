import { formatTableLine } from '@/core/sales/table-reference';

export function formatComanda({ sale, products, branch, tenant }) {
  const lines = [
    tenant?.name ?? 'POSANT',
    branch?.name ?? '',
    `Venta #${sale.id}`,
    formatTableLine(sale.table),
    `Pedido: ${sale.orderType}`,
    '--- COMANDA ---',
  ];
  for (const item of products) {
    lines.push(`${item.quantity}x ${item.product?.name ?? item.productId}`);
    if (item.observation) lines.push(`  Obs: ${item.observation}`);
    for (const add of item.additions ?? []) lines.push(`  + ${add.name}`);
  }
  if (sale.generalObservation) lines.push(`General: ${sale.generalObservation}`);
  return lines.filter(Boolean).join('\n');
}

export function formatTicket({ sale, products, branch, tenant }) {
  const lines = [
    tenant?.name ?? 'POSANT',
    tenant?.nit ? `NIT: ${tenant.nit}` : '',
    branch?.address ?? '',
    branch?.phone ?? '',
    `Venta #${sale.id}`,
    formatTableLine(sale.table),
    '--- TICKET ---',
  ];
  for (const item of products) {
    const extras = (item.additions ?? []).reduce((s, a) => s + Number(a.price), 0);
    const lineTotal = (Number(item.unitPrice) + extras) * item.quantity;
    lines.push(`${item.quantity}x ${item.product?.name ?? item.productId}  $${lineTotal.toFixed(0)}`);
  }
  lines.push(`Subtotal: $${Number(sale.subtotal).toFixed(0)}`);
  lines.push(`Total: $${Number(sale.totalAmount).toFixed(0)}`);
  if (sale.orderType === 'DELIVERY' && Number(sale.deliveryFee) > 0) {
    lines.push(`Domicilio (no incluido): $${Number(sale.deliveryFee).toFixed(0)}`);
  }
  lines.push(`Pago: ${sale.paymentType}`);
  if (sale.paymentType === 'CASH' && sale.cashReceived != null) {
    lines.push(`Recibido: $${Number(sale.cashReceived).toFixed(0)}`);
    lines.push(`Cambio: $${Number(sale.changeAmount ?? 0).toFixed(0)}`);
  }
  return lines.filter(Boolean).join('\n');
}

export async function sendThermalComanda(apiUrl, payload) {
  try {
    const res = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: formatComanda(payload), saleId: payload.sale.id }),
      signal: AbortSignal.timeout(4000),
    });
    return { ok: res.ok, status: res.status };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

export function buildWhatsAppLink({ sale, products, branch, tenant, phone = '' }) {
  const text = formatTicket({ sale, products, branch, tenant });
  const clean = phone.replace(/[^\d]/g, '');
  return `https://wa.me/${clean}?text=${encodeURIComponent(text)}`;
}
