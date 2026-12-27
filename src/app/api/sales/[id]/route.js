import { guard } from '@/core/tenancy/context';
import { withErrorHandling } from '@/core/errors';
import { getSale, updateSale, voidSale } from '@/application/sales/sale-service';

export const GET = withErrorHandling(async (_req, { params }) => {
  const ctx = await guard('sales:read');
  const { id } = await params;
  return Response.json({ item: await getSale(ctx, id) });
});

export const PATCH = withErrorHandling(async (req, { params }) => {
  const ctx = await guard('sales:update');
  const { id } = await params;
  return Response.json(await updateSale(ctx, id, await req.json()));
});

export const DELETE = withErrorHandling(async (req, { params }) => {
  const ctx = await guard('sales:void');
  const { id } = await params;
  let reason;
  try {
    const body = await req.json();
    reason = body?.reason;
  } catch {}
  return Response.json({ item: await voidSale(ctx, id, reason) });
});
