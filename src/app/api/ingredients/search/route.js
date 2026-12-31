import { guard } from '@/core/tenancy/context';
import { withErrorHandling } from '@/core/errors';
import prisma from '@/infrastructure/db/prisma/client';

export const GET = withErrorHandling(async (req) => {
  const ctx = await guard('ingredients:read');
  const { searchParams } = new URL(req.url);
  const q = String(searchParams.get('q') ?? '').trim().slice(0, 80);
  const where = { tenantId: ctx.tenantId };
  if (q) {
    where.OR = [
      { name: { contains: q } },
      { origin: { contains: q } },
      { provider: { name: { contains: q } } },
      { category: { name: { contains: q } } },
    ];
  }
  const items = await prisma.ingredient.findMany({
    where,
    orderBy: { name: 'asc' },
    take: 30,
    select: { id: true, name: true, stock: true, typeUnity: true },
  });
  return Response.json({
    items: items.map((i) => ({ value: i.id, label: `${i.name} (${i.stock} ${i.typeUnity})` })),
  });
});
