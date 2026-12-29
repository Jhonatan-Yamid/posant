import { guard } from '@/core/tenancy/context';
import { withErrorHandling } from '@/core/errors';
import { getMovementImage } from '@/application/providers/provider-service';

export const GET = withErrorHandling(async (_req, { params }) => {
  const ctx = await guard('providers:read');
  const { id } = await params;
  const imageUrl = await getMovementImage(ctx, id);
  return Response.redirect(imageUrl, 302);
});
