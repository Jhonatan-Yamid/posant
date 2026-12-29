import { guard } from '@/core/tenancy/context';
import { withErrorHandling } from '@/core/errors';
import { getCurrentSession, openSession } from '@/application/cash/cash-session-service';

export const GET = withErrorHandling(async () => {
  const ctx = await guard('cash:open');
  return Response.json({ item: await getCurrentSession(ctx) });
});

export const POST = withErrorHandling(async (req) => {
  const ctx = await guard('cash:open');
  const body = await req.json().catch(() => ({}));
  return Response.json({ item: await openSession(ctx, body) }, { status: 201 });
});
