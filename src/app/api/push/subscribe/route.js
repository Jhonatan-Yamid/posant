import { z } from 'zod';
import { guard } from '@/core/tenancy/context';
import { badRequest, withErrorHandling } from '@/core/errors';
import prisma from '@/infrastructure/db/prisma/client';

const subscribeSchema = z.object({
  endpoint: z.string().url().refine((v) => v.startsWith('https://'), 'Endpoint HTTPS requerido'),
  expirationTime: z.number().nullable().optional(),
  keys: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) }),
});

export const GET = withErrorHandling(async () => {
  const ctx = await guard('settings:read');
  const count = await prisma.subscription.count({ where: { tenantId: ctx.tenantId } });
  return Response.json({ subscribers: count });
});

export const POST = withErrorHandling(async (req) => {
  const ctx = await guard('settings:read');
  const input = subscribeSchema.parse(await req.json());
  await prisma.subscription.upsert({
    where: { tenantId_endpoint: { tenantId: ctx.tenantId, endpoint: input.endpoint } },
    create: {
      tenantId: ctx.tenantId,
      endpoint: input.endpoint,
      expirationTime: input.expirationTime ? new Date(input.expirationTime) : null,
      keys: JSON.stringify(input.keys),
    },
    update: {
      expirationTime: input.expirationTime ? new Date(input.expirationTime) : null,
      keys: JSON.stringify(input.keys),
    },
  });
  return Response.json({ ok: true });
});

export const DELETE = withErrorHandling(async (req) => {
  const ctx = await guard('settings:read');
  const body = await req.json().catch(() => ({}));
  if (!body?.endpoint || typeof body.endpoint !== 'string') {
    throw badRequest('Endpoint requerido');
  }
  await prisma.subscription.deleteMany({ where: { tenantId: ctx.tenantId, endpoint: body.endpoint } });
  return Response.json({ ok: true });
});
