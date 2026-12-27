import { guard } from '@/core/tenancy/context';
import { withErrorHandling } from '@/core/errors';
import { adjustInventory } from '@/application/inventory/inventory-service';

export const POST = withErrorHandling(async (req) => {
  const ctx = await guard('inventory:adjust');
  return Response.json({ item: await adjustInventory(ctx, await req.json()) });
});
