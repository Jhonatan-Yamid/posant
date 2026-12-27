import { guard } from '@/core/tenancy/context';
import { withErrorHandling } from '@/core/errors';
import { updateDraft } from '@/application/pricing/price-draft-service';

export const PATCH = withErrorHandling(async (req, { params }) => {
  const ctx = await guard('pricing:update');
  const { id } = await params;
  return Response.json({ item: await updateDraft(ctx, id, await req.json()) });
});
