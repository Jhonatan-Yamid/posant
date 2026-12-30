import { guard } from '@/core/tenancy/context';
import { withErrorHandling } from '@/core/errors';
import { getVapidConfig } from '@/infrastructure/push/web-push-sender';

export const GET = withErrorHandling(async () => {
  await guard('settings:read');
  const config = getVapidConfig();
  return Response.json({ publicKey: config?.publicKey ?? null });
});
