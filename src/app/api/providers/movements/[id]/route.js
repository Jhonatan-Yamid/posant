import { guard } from '@/core/tenancy/context';
import { withErrorHandling } from '@/core/errors';
import { deleteMovement } from '@/application/providers/provider-service';

export const DELETE = withErrorHandling(async (_req, { params }) => {
  const ctx = await guard('providers:movements');
  const { id } = await params;
  return Response.json({ ok: await deleteMovement(ctx, id) });
});
