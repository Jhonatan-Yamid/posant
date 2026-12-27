import { z } from 'zod';
import { guard } from '@/core/tenancy/context';
import { withErrorHandling } from '@/core/errors';
import prisma from '@/infrastructure/db/prisma/client';

const settingsSchema = z.object({
  name: z.string().min(1).max(160).optional(),
  nit: z.string().max(40).nullable().optional(),
  address: z.string().max(300).nullable().optional(),
  phone: z.string().max(40).nullable().optional(),
  themeMode: z.enum(['LIGHT', 'DARK']).optional(),
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  logoUrl: z.string().max(500).nullable().optional(),
  taxPercentage: z.number().min(0).max(100).optional(),
  stockZeroPolicy: z.enum(['BLOCK', 'CLAMP_ZERO']).optional(),
  capabilities: z.record(z.string(), z.union([z.boolean(), z.string()])).nullable().optional(),
  branchId: z.number().int().positive().optional(),
  branchName: z.string().min(1).max(160).optional(),
  branchAddress: z.string().max(300).nullable().optional(),
  branchPhone: z.string().max(40).nullable().optional(),
  printerApi: z.string().max(500).nullable().optional(),
});

export const GET = withErrorHandling(async () => {
  const ctx = await guard('settings:read');
  const [tenant, branches] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: ctx.tenantId } }),
    prisma.branch.findMany({ where: { tenantId: ctx.tenantId }, orderBy: { name: 'asc' } }),
  ]);
  return Response.json({ tenant, branches });
});

export const PATCH = withErrorHandling(async (req) => {
  const ctx = await guard('settings:update');
  const data = settingsSchema.parse(await req.json());
  const { branchId, branchName, branchAddress, branchPhone, printerApi, ...tenantData } = data;
  const tenant = Object.keys(tenantData).length
    ? await prisma.tenant.update({ where: { id: ctx.tenantId }, data: tenantData })
    : await prisma.tenant.findUnique({ where: { id: ctx.tenantId } });

  const branchData = { branchName, branchAddress, branchPhone, printerApi };
  const hasBranchData = Object.values(branchData).some((v) => v !== undefined);
  let branch = null;
  if (hasBranchData) {
    const targetId = branchId ?? ctx.branchId;
    branch = await prisma.branch.update({
      where: { id: targetId },
      data: {
        ...(branchName !== undefined ? { name: branchName } : {}),
        ...(branchAddress !== undefined ? { address: branchAddress } : {}),
        ...(branchPhone !== undefined ? { phone: branchPhone } : {}),
        ...(printerApi !== undefined ? { printerApi } : {}),
      },
    });
  }
  return Response.json({ tenant, branch });
});
