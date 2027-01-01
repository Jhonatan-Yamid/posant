import prisma from '@/infrastructure/db/prisma/client';
import { conflict, notFound } from '@/core/errors';
import { requirePermission } from '@/core/tenancy/context';
import { roundMoney } from '@/core/sales/pricing';

export async function listStaffDebts(ctx, { paid, userId } = {}) {
  requirePermission(ctx, 'staff:read');
  const where = {
    tenantId: ctx.tenantId,
    isStaffSale: true,
    status: { not: 'VOIDED' },
  };
  if (ctx.role === 'WORKER') where.staffUserId = ctx.userId;
  else if (userId) where.staffUserId = Number(userId);
  if (paid === 'true') where.staffDebtPaidAt = { not: null };
  if (paid === 'false') where.staffDebtPaidAt = null;

  const rows = await prisma.sale.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    include: {
      staffUser: { select: { id: true, username: true, email: true } },
      staffDebtPaidBy: { select: { id: true, username: true } },
      user: { select: { id: true, username: true } },
      products: { include: { product: { select: { id: true, name: true } }, additions: true } },
    },
  });

  const items = rows.map((s) => ({
    id: s.id,
    createdAt: s.createdAt,
    orderType: s.orderType,
    table: s.table,
    generalObservation: s.generalObservation,
    status: s.status,
    staffUserId: s.staffUserId,
    subtotal: s.subtotal,
    staffDiscountPercent: s.staffDiscountPercent,
    staffDiscountAmount: s.staffDiscountAmount,
    staffDebtAmount: s.staffDebtAmount,
    staffDebtPaidAt: s.staffDebtPaidAt,
    staffDebtPaidBy: s.staffDebtPaidBy,
    staffUser: s.staffUser,
    createdBy: s.user,
    products: s.products.map((sp) => ({
      id: sp.id,
      productId: sp.productId,
      name: sp.product?.name ?? 'Producto',
      quantity: sp.quantity,
      unitPrice: sp.unitPrice,
      additions: sp.additions,
    })),
  }));

  const users = ctx.role === 'ADMIN'
    ? await prisma.user.findMany({
        where: { tenantId: ctx.tenantId, role: { in: ['ADMIN', 'WORKER'] } },
        orderBy: { username: 'asc' },
        select: { id: true, username: true },
      })
    : [];

  const totalPending = roundMoney(items.filter((i) => !i.staffDebtPaidAt).reduce((sum, i) => sum + Number(i.staffDebtAmount), 0));
  return { items, totalPending, users };
}

export async function markStaffDebtPaid(ctx, saleId) {
  requirePermission(ctx, 'staff:pay');
  const id = Number(saleId);
  if (!Number.isInteger(id) || id <= 0) throw notFound('Factura de consumo personal no encontrada');
  const sale = await prisma.sale.findFirst({
    where: { id, tenantId: ctx.tenantId, isStaffSale: true },
  });
  if (!sale) throw notFound('Factura de consumo personal no encontrada');
  if (sale.status === 'VOIDED') throw conflict('La factura está anulada');
  if (sale.staffDebtPaidAt) throw conflict('Esta factura ya fue marcada como pagada');

  const updated = await prisma.sale.update({
    where: { id: sale.id },
    data: { staffDebtPaidAt: new Date(), staffDebtPaidById: ctx.userId },
    include: {
      staffUser: { select: { id: true, username: true } },
      staffDebtPaidBy: { select: { id: true, username: true } },
    },
  });
  return { item: updated };
}
