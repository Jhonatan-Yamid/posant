import { guard } from '@/core/tenancy/context';
import { withErrorHandling } from '@/core/errors';
import { getRecentTransfers } from '@/application/transfers/transfer-service';

export const GET = withErrorHandling(async () => {
  const ctx = await guard('sales:read');
  const transfers = await getRecentTransfers(ctx.tenantId, { limit: 5 });
  return Response.json({ transfers });
});
