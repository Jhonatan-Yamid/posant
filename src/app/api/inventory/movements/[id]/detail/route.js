import { guard } from '@/core/tenancy/context';
import { withErrorHandling } from '@/core/errors';
import { getMovementDetail } from '@/application/inventory/inventory-service';

export const GET = withErrorHandling(async (_req, { params }) => {
  const ctx = await guard('inventory:movements');
  const { id } = await params;
  return Response.json(await getMovementDetail(ctx, id));
});
