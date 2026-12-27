import { guard } from '@/core/tenancy/context';
import { withErrorHandling } from '@/core/errors';
import { addBatchItems } from '@/application/pricing/price-draft-service';

export const POST = withErrorHandling(async (req, { params }) => {
  const ctx = await guard('pricing:update');
  const { id } = await params;
  return Response.json({ item: await addBatchItems(ctx, id, await req.json()) }, { status: 201 });
});
