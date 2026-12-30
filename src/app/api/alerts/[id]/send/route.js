import { guard } from '@/core/tenancy/context';
import { withErrorHandling } from '@/core/errors';
import { sendAlertNow } from '@/application/notifications/alert-service';

export const POST = withErrorHandling(async (_req, { params }) => {
  const ctx = await guard('settings:update');
  const { id } = await params;
  return Response.json(await sendAlertNow(ctx, id));
});
