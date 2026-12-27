import { guard } from '@/core/tenancy/context';
import { withErrorHandling } from '@/core/errors';
import { closeSession } from '@/application/cash/cash-session-service';

export const POST = withErrorHandling(async (req, { params }) => {
  const ctx = await guard('cash:close');
  const { id } = await params;
  return Response.json({ item: await closeSession(ctx, id, await req.json()) });
});
