import { guard } from '@/core/tenancy/context';
import { badRequest, withErrorHandling } from '@/core/errors';
import { getInventoryOrder, saveInventoryOrder, resetInventoryOrder } from '@/application/inventory/inventory-order-service';

export const GET = withErrorHandling(async () => {
  const ctx = await guard('inventory:read');
  return Response.json(await getInventoryOrder(ctx));
});

export const POST = withErrorHandling(async (req) => {
  const ctx = await guard('inventory:adjust');
  const body = await req.json().catch(() => { throw badRequest('JSON inválido'); });
  return Response.json(await saveInventoryOrder(ctx, body));
});

export const DELETE = withErrorHandling(async () => {
  const ctx = await guard('inventory:adjust');
  return Response.json(await resetInventoryOrder(ctx));
});
