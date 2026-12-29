import { guard } from '@/core/tenancy/context';
import { withErrorHandling } from '@/core/errors';
import { getDailySalesTotals } from '@/application/sales/sale-service';

export const GET = withErrorHandling(async (req) => {
  const ctx = await guard('sales:totals');
  const date = new URL(req.url).searchParams.get('date') ?? undefined;
  return Response.json(await getDailySalesTotals(ctx, { date }));
});
