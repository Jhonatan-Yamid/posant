import { guard } from '@/core/tenancy/context';
import { withErrorHandling } from '@/core/errors';
import { cancelBatch } from '@/application/pricing/price-draft-service';

export const POST = withErrorHandling(async (_req, { params }) => {
  const ctx = await guard('pricing:update');
  const { id } = await params;
  return Response.json({ item: await cancelBatch(ctx, id) });
});
