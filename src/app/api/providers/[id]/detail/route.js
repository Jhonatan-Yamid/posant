import { guard } from '@/core/tenancy/context';
import { withErrorHandling } from '@/core/errors';
import { getProviderDetail } from '@/application/providers/provider-service';

export const GET = withErrorHandling(async (_req, { params }) => {
  const ctx = await guard('providers:read');
  const { id } = await params;
  return Response.json({ item: await getProviderDetail(ctx, id) });
});
