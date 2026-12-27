import { guard } from '@/core/tenancy/context';
import { withErrorHandling } from '@/core/errors';
import { getMovements } from '@/application/inventory/inventory-service';

export const GET = withErrorHandling(async (req) => {
  const ctx = await guard('inventory:movements');
  const params = Object.fromEntries(new URL(req.url).searchParams.entries());
  return Response.json(await getMovements(ctx, params));
});
