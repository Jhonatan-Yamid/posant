import { z } from 'zod';
import { guard } from '@/core/tenancy/context';
import { withErrorHandling } from '@/core/errors';
import { encryptSecret, decryptSecret } from '@/core/security/secret-box';
import prisma from '@/infrastructure/db/prisma/client';

const nullableText = (max) =>
  z.string().trim().max(max).nullable().optional().transform((v) => (v === '' ? null : v));

const settingsSchema = z.object({
  name: z.string().min(1).max(160).optional(),
  nit: z.string().max(40).nullable().optional(),
  address: z.string().max(300).nullable().optional(),
  phone: z.string().max(40).nullable().optional(),
  themeMode: z.enum(['LIGHT', 'DARK']).optional(),
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  logoUrl: z.string().max(500).nullable().optional(),
  taxPercentage: z.number().min(0).max(100).optional(),
  staffDiscountPercent: z.number().min(0).max(100).optional(),
  stockZeroPolicy: z.enum(['BLOCK', 'CLAMP_ZERO']).optional(),
  capabilities: z.record(z.string(), z.union([z.boolean(), z.string()])).nullable().optional(),
  cloudinaryCloudName: z.string().trim().max(100).nullable().optional(),
  cloudinaryApiKey: z.string().trim().max(100).nullable().optional(),
  cloudinaryApiSecret: z.string().trim().max(200).nullable().optional(),
  cloudinaryFolder: z.string().trim().max(191).nullable().optional(),
  clearCloudinary: z.boolean().optional(),
  imapUser: z.union([z.string().trim().email(), z.literal('')]).nullable().optional().transform((v) => (v === '' ? null : v)),
  imapPassword: z.string().trim().max(200).nullable().optional(),
  imapHost: nullableText(191),
  imapPort: z.union([z.number().int().min(1).max(65535), z.literal('')]).nullable().optional().transform((v) => (v === '' ? null : v)),
  imapMailbox: nullableText(100),
  imapSender: nullableText(191),
  clearImap: z.boolean().optional(),
  branchId: z.number().int().positive().optional(),
  branchName: z.string().min(1).max(160).optional(),
  branchAddress: z.string().max(300).nullable().optional(),
  branchPhone: z.string().max(40).nullable().optional(),
  printerApi: z.string().max(500).nullable().optional(),
});

// Los secretos de Cloudinary e IMAP nunca salen del servidor.
export function sanitizeTenant(tenant) {
  if (!tenant) return tenant;
  const { cloudinaryApiSecret, imapPassword, ...safe } = tenant;
  return {
    ...safe,
    cloudinaryConfigured: Boolean(
      safe.cloudinaryCloudName && safe.cloudinaryApiKey && decryptSecret(cloudinaryApiSecret)
    ),
    imapConfigured: Boolean(safe.imapUser && decryptSecret(imapPassword)),
  };
}

export const GET = withErrorHandling(async () => {
  const ctx = await guard('settings:read');
  const [tenant, branches] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: ctx.tenantId } }),
    prisma.branch.findMany({ where: { tenantId: ctx.tenantId }, orderBy: { name: 'asc' } }),
  ]);
  return Response.json({ tenant: sanitizeTenant(tenant), branches });
});

export const PATCH = withErrorHandling(async (req) => {
  const ctx = await guard('settings:update');
  const data = settingsSchema.parse(await req.json());
  const {
    branchId, branchName, branchAddress, branchPhone, printerApi,
    cloudinaryApiSecret, clearCloudinary,
    imapPassword, clearImap,
    ...tenantData
  } = data;

  if (clearCloudinary) {
    tenantData.cloudinaryCloudName = null;
    tenantData.cloudinaryApiKey = null;
    tenantData.cloudinaryApiSecret = null;
    tenantData.cloudinaryFolder = null;
  } else if (cloudinaryApiSecret) {
    tenantData.cloudinaryApiSecret = encryptSecret(cloudinaryApiSecret);
  }

  if (clearImap) {
    tenantData.imapUser = null;
    tenantData.imapPassword = null;
    tenantData.imapHost = null;
    tenantData.imapPort = null;
    tenantData.imapMailbox = null;
    tenantData.imapSender = null;
  } else if (imapPassword) {
    tenantData.imapPassword = encryptSecret(imapPassword);
  }

  const tenant = Object.keys(tenantData).length
    ? await prisma.tenant.update({ where: { id: ctx.tenantId }, data: tenantData })
    : await prisma.tenant.findUnique({ where: { id: ctx.tenantId } });

  const branchData = { branchName, branchAddress, branchPhone, printerApi };
  const hasBranchData = Object.values(branchData).some((v) => v !== undefined);
  let branch = null;
  if (hasBranchData) {
    const targetId = branchId ?? ctx.branchId;
    branch = await prisma.branch.update({
      where: { id: targetId, tenantId: ctx.tenantId },
      data: {
        ...(branchName !== undefined ? { name: branchName } : {}),
        ...(branchAddress !== undefined ? { address: branchAddress } : {}),
        ...(branchPhone !== undefined ? { phone: branchPhone } : {}),
        ...(printerApi !== undefined ? { printerApi } : {}),
      },
    });
  }
  return Response.json({ tenant: sanitizeTenant(tenant), branch });
});
