import { requireSuperAdmin } from '@/core/tenancy/context';
import { badRequest, withErrorHandling } from '@/core/errors';
import { createTenant, listTenants } from '@/application/platform/create-tenant';

export const GET = withErrorHandling(async () => {
  await requireSuperAdmin();
  return Response.json({ items: await listTenants() });
});

export const POST = withErrorHandling(async (req) => {
  const ctx = await requireSuperAdmin();
  const body = await req.json().catch(() => {
    throw badRequest('JSON inválido');
  });
  const created = await createTenant(body, ctx.userId);
  return Response.json(created, { status: 201 });
});
