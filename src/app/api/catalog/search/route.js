import { guard } from '@/core/tenancy/context';
import { withErrorHandling } from '@/core/errors';
import { calculateRappiPrice } from '@/core/sales/pricing';
import prisma from '@/infrastructure/db/prisma/client';

// Read-only catalog for POS operation (both ADMIN and WORKER).
export const GET = withErrorHandling(async (req) => {
  const ctx = await guard('sales:create');
  const { searchParams } = new URL(req.url);
  const q = String(searchParams.get('q') ?? '').trim();
  const take = Math.min(Math.max(Number(searchParams.get('limit') || 1000) || 1000, 1), 1000);
  const where = {
    tenantId: ctx.tenantId,
    isActive: true,
    ...(q ? { OR: [{ name: { contains: q } }, { barcode: { contains: q } }, { category: { name: { contains: q } } }] } : {}),
  };
  const [raw, tenant] = await Promise.all([
    prisma.product.findMany({
      where,
      select: {
        id: true, name: true, price: true, stock: true, minStock: true,
        typeUnity: true, barcode: true, categoryId: true, isStaffDiscountExempt: true, hasDirectStock: true,
        category: { select: { name: true, isAddition: true } },
        ingredients: { select: { ingredientId: true, quantity: true } },
      },
      orderBy: [{ category: { name: 'asc' } }, { name: 'asc' }],
      take,
    }),
    prisma.tenant.findUnique({ where: { id: ctx.tenantId }, select: { rappiMarginPercent: true } }),
  ]);
  const percent = Number(tenant?.rappiMarginPercent ?? 35);
  const items = raw.map(({ category, ...p }) => ({
    ...p,
    rappiPrice: calculateRappiPrice(p.price, percent),
    category: category?.name ?? 'Desconocida',
    isAddition: Boolean(category?.isAddition),
  }));
  return Response.json({ items });
});
