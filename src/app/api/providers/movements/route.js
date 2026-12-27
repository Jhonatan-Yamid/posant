import { guard } from '@/core/tenancy/context';
import { withErrorHandling } from '@/core/errors';
import { createMovement } from '@/application/providers/provider-service';

export const POST = withErrorHandling(async (req) => {
  const ctx = await guard('providers:movements');
  const item = await createMovement(ctx, await req.json());
  return Response.json({ item }, { status: 201 });
});
