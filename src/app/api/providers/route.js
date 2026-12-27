import { entityRoutes } from '@/infrastructure/http/crud-factory';
import prisma from '@/infrastructure/db/prisma/client';

export const { GET, POST } = entityRoutes('providers', {
  async list(ctx, { where, skip, take }) {
    const [items, total] = await Promise.all([
      prisma.provider.findMany({
        where,
        include: { movements: { select: { type: true, amount: true } } },
        skip,
        take,
        orderBy: { createdAt: 'desc' },
      }),
      prisma.provider.count({ where }),
    ]);
    return {
      items: items.map(({ movements, ...p }) => ({
        ...p,
        balance: Math.round(
          movements.reduce((s, m) => s + (m.type === 'INVOICE' ? m.amount : -m.amount), 0) * 100
        ) / 100,
      })),
      total,
    };
  },
});
