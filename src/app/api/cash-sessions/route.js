import { guard } from '@/core/tenancy/context';
import { withErrorHandling } from '@/core/errors';
import { getCurrentSession, openSession, listSessions } from '@/application/cash/cash-session-service';

export const GET = withErrorHandling(async (req) => {
  const ctx = await guard('cash:read');
  const { searchParams } = new URL(req.url);
  if (searchParams.get('history') === 'true') {
    return Response.json(await listSessions(ctx, Object.fromEntries(searchParams.entries())));
  }
  return Response.json({ item: await getCurrentSession(ctx) });
});

export const POST = withErrorHandling(async (req) => {
  const ctx = await guard('cash:open');
  const body = await req.json().catch(() => ({}));
  return Response.json({ item: await openSession(ctx, body) }, { status: 201 });
});
