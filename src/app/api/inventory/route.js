import { guard } from '@/core/tenancy/context';
import { withErrorHandling } from '@/core/errors';
import { getInventoryOverview } from '@/application/inventory/inventory-service';

export const GET = withErrorHandling(async (req) => {
  const ctx = await guard('inventory:read');
  const { searchParams } = new URL(req.url);
  return Response.json(
    await getInventoryOverview(ctx, {
      q: searchParams.get('q') ?? '',
      lowOnly: searchParams.get('lowOnly') === 'true',
    })
  );
});
