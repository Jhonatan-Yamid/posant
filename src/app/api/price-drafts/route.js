import { guard } from '@/core/tenancy/context';
import { withErrorHandling } from '@/core/errors';
import { listBatches, createBatch } from '@/application/pricing/price-draft-service';

export const GET = withErrorHandling(async () => {
  const ctx = await guard('pricing:read');
  return Response.json({ items: await listBatches(ctx) });
});

export const POST = withErrorHandling(async (req) => {
  const ctx = await guard('pricing:create');
  return Response.json({ item: await createBatch(ctx, await req.json()) }, { status: 201 });
});
