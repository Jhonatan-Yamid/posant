import { guard } from '@/core/tenancy/context';
import { withErrorHandling } from '@/core/errors';
import { getSalesReport } from '@/application/reports/report-service';

export const GET = withErrorHandling(async (req) => {
  const ctx = await guard('reports:read');
  const params = Object.fromEntries(new URL(req.url).searchParams.entries());
  return Response.json(await getSalesReport(ctx, params));
});
