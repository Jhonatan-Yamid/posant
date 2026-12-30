import { withErrorHandling, unauthorized } from '@/core/errors';
import { sendDueAlerts } from '@/application/notifications/alert-service';

export const POST = withErrorHandling(async (req) => {
  const secret = process.env.CRON_SECRET;
  const header = req.headers.get('authorization') ?? '';
  if (!secret || header !== `Bearer ${secret}`) throw unauthorized();
  return Response.json(await sendDueAlerts());
});
