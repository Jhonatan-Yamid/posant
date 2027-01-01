import { guard } from '@/core/tenancy/context';
import { withErrorHandling } from '@/core/errors';
import { markStaffDebtPaid } from '@/application/staff/staff-debt-service';

export const POST = withErrorHandling(async (_req, { params }) => {
  const ctx = await guard('staff:pay');
  const { saleId } = await params;
  return Response.json(await markStaffDebtPaid(ctx, saleId));
});
