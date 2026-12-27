import { guard } from '@/core/tenancy/context';
import { withErrorHandling } from '@/core/errors';
import { publishBatch } from '@/application/pricing/price-draft-service';

export const POST = withErrorHandling(async (_req, { params }) => {
  const ctx = await guard('pricing:publish');
  const { id } = await params;
  return Response.json({ item: await publishBatch(ctx, id) });
});
