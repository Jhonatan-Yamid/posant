import { guard } from '@/core/tenancy/context';
import { withErrorHandling } from '@/core/errors';
import { listStaffDebts } from '@/application/staff/staff-debt-service';

export const GET = withErrorHandling(async (req) => {
  const ctx = await guard('staff:read');
  const { searchParams } = new URL(req.url);
  return Response.json(await listStaffDebts(ctx, {
    paid: searchParams.get('paid') ?? undefined,
    userId: searchParams.get('userId') ?? undefined,
  }));
});
