import { z } from 'zod';
import prisma from '@/infrastructure/db/prisma/client';
import { badRequest, notFound } from '@/core/errors';
import { getCloudinaryConfig, parseReceiptImage, uploadProviderReceipt, destroyProviderReceipt } from '@/infrastructure/storage/cloudinary-uploader';

async function tenantCloudinary(ctx) {
  const tenant = await prisma.tenant.findUnique({ where: { id: ctx.tenantId } });
  return getCloudinaryConfig(tenant);
}

export async function getProviderDetail(ctx, id) {
  const [provider, config] = await Promise.all([
    prisma.provider.findFirst({
      where: { id: Number(id), tenantId: ctx.tenantId },
      include: {
        ingredients: { include: { category: true } },
        products: { include: { product: true } },
        movements: { orderBy: { createdAt: 'desc' } },
      },
    }),
    tenantCloudinary(ctx),
  ]);
  if (!provider) throw notFound('Proveedor no encontrado');
  const balance = provider.movements.reduce(
    (sum, m) => sum + (m.type === 'INVOICE' ? Number(m.amount) : -Number(m.amount)),
    0
  );
  const { movements, ...rest } = provider;
  return {
    ...rest,
    cloudinaryConfigured: Boolean(config),
    balance: Math.round(balance * 100) / 100,
    movements: movements.map(({ imageUrl, ...m }) => ({ ...m, hasImage: Boolean(imageUrl) })),
  };
}

const movementSchema = z.object({
  providerId: z.number().int().positive(),
  type: z.enum(['INVOICE', 'PAYMENT']),
  amount: z.number().positive(),
  description: z.string().max(500).nullable().optional(),
  image: z.string().max(7_000_000).nullable().optional(),
  imageUrl: z.string().max(500).nullable().optional(),
});

export async function createMovement(ctx, raw) {
  const input = movementSchema.parse(raw);
  const [provider, config] = await Promise.all([
    prisma.provider.findFirst({ where: { id: input.providerId, tenantId: ctx.tenantId } }),
    tenantCloudinary(ctx),
  ]);
  if (!provider) throw notFound('Proveedor no encontrado');

  const rawImage = input.image || input.imageUrl || null;
  let imageUrl = null;
  if (rawImage) {
    if (!config) throw badRequest('Configure Cloudinary en Configuración antes de adjuntar comprobantes');
    const parsed = parseReceiptImage(rawImage, config.cloudName);
    imageUrl = parsed.kind === 'data'
      ? await uploadProviderReceipt(config, parsed)
      : parsed.url;
  }

  return prisma.providerMovement.create({
    data: {
      tenantId: ctx.tenantId,
      providerId: provider.id,
      type: input.type,
      amount: input.amount,
      description: input.description ?? null,
      imageUrl,
    },
  });
}

export async function getMovementImage(ctx, id) {
  const movement = await prisma.providerMovement.findFirst({
    where: { id: Number(id), tenantId: ctx.tenantId },
    select: { imageUrl: true },
  });
  if (!movement) throw notFound('Movimiento no encontrado');
  if (!movement.imageUrl) throw notFound('Comprobante no encontrado');
  return movement.imageUrl;
}

export async function deleteMovement(ctx, id) {
  const movement = await prisma.providerMovement.findFirst({
    where: { id: Number(id), tenantId: ctx.tenantId },
  });
  if (!movement) throw notFound('Movimiento no encontrado');
  await prisma.providerMovement.delete({ where: { id: movement.id } });
  if (movement.imageUrl) {
    const config = await tenantCloudinary(ctx);
    if (config) await destroyProviderReceipt(config, movement.imageUrl);
  }
  return true;
}
