import { guard } from '@/core/tenancy/context';
import { withErrorHandling } from '@/core/errors';
import { verifyImapSettings } from '@/application/transfers/transfer-service';

export const POST = withErrorHandling(async () => {
  const ctx = await guard('settings:update');
  return Response.json(await verifyImapSettings(ctx.tenantId));
});
