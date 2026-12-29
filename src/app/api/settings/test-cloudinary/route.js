import { guard } from '@/core/tenancy/context';
import { badRequest, withErrorHandling } from '@/core/errors';
import prisma from '@/infrastructure/db/prisma/client';
import { getCloudinaryConfig, testCloudinaryConfig } from '@/infrastructure/storage/cloudinary-uploader';

export const POST = withErrorHandling(async () => {
  const ctx = await guard('settings:update');
  const tenant = await prisma.tenant.findUnique({ where: { id: ctx.tenantId } });
  const config = getCloudinaryConfig(tenant);
  if (!config) throw badRequest('Configure Cloudinary y guarde antes de probar la conexión');
  return Response.json({ ok: await testCloudinaryConfig(config) });
});
