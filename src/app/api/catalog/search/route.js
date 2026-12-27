import { guard } from '@/core/tenancy/context';
import { withErrorHandling } from '@/core/errors';
import prisma from '@/infrastructure/db/prisma/client';

// Read-only catalog for POS operation (both ADMIN and WORKER).
export const GET = withErrorHandling(async (req) => {
  const ctx = await guard('sales:create');
  const q = String(new URL(req.url).searchParams.get('q') ?? '').trim();
  const where = {
    tenantId: ctx.tenantId,
    isActive: true,
    ...(q ? { OR: [{ name: { contains: q } }, { barcode: { contains: q } }, { category: { contains: q } }] } : {}),
  };
  const products = await prisma.product.findMany({
    where,
    select: {
      id: true, name: true, price: true, rappiPrice: true, stock: true, minStock: true,
      typeUnity: true, barcode: true, category: true,
      ingredients: { select: { ingredientId: true, quantity: true } },
    },
    orderBy: [{ category: 'asc' }, { name: 'asc' }],
    take: 500,
  });
  return Response.json({ items: products });
});
