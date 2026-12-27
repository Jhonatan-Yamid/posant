import { guard } from '@/core/tenancy/context';
import { withErrorHandling } from '@/core/errors';
import { paySale } from '@/application/sales/sale-service';

export const POST = withErrorHandling(async (req, { params }) => {
  const ctx = await guard('sales:pay');
  const { id } = await params;
  return Response.json({ item: await paySale(ctx, id, await req.json()) });
});
