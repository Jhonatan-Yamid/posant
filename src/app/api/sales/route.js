import { guard } from '@/core/tenancy/context';
import { withErrorHandling } from '@/core/errors';
import { createSale, listSales } from '@/application/sales/sale-service';

export const GET = withErrorHandling(async (req) => {
  const ctx = await guard('sales:read');
  const params = Object.fromEntries(new URL(req.url).searchParams.entries());
  return Response.json(await listSales(ctx, params));
});

export const POST = withErrorHandling(async (req) => {
  const ctx = await guard('sales:create');
  return Response.json(await createSale(ctx, await req.json()), { status: 201 });
});
