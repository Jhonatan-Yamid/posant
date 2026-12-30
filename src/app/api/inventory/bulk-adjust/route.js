import { guard } from '@/core/tenancy/context';
import { withErrorHandling } from '@/core/errors';
import { bulkAdjustInventory } from '@/application/inventory/inventory-service';

export const POST = withErrorHandling(async (req) => {
  const ctx = await guard('inventory:adjust');
  const body = await req.json().catch(() => ({}));
  return Response.json(await bulkAdjustInventory(ctx, body));
});
