import { getContext, requireAuth } from '@/core/tenancy/context';
import { withErrorHandling } from '@/core/errors';
import prisma from '@/infrastructure/db/prisma/client';

export const GET = withErrorHandling(async () => {
  const ctx = await requireAuth();
  const [tenant, branches, games] = await Promise.all([
    prisma.tenant.findUnique({
      where: { id: ctx.tenantId },
      select: {
        id: true,
        name: true,
        slug: true,
        type: true,
        nit: true,
        address: true,
        phone: true,
        themeMode: true,
        primaryColor: true,
        logoUrl: true,
        taxPercentage: true,
        stockZeroPolicy: true,
        capabilities: true,
      },
    }),
    prisma.branch.findMany({
      where: { tenantId: ctx.tenantId, isActive: true },
      orderBy: { name: 'asc' },
    }),
    prisma.game.findMany({ where: { tenantId: ctx.tenantId }, orderBy: { name: 'asc' } }),
  ]);
  return Response.json({ ...ctx, tenant, branches, games });
});
