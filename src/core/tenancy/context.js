import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { forbidden, unauthorized } from '@/core/errors';
import { can } from '@/config/permissions';
import CapabilityRegistry from '@/modules/registry/capability-registry';
import { enterTenantScope } from '@/infrastructure/db/prisma/tenant-guard';

export async function getContext() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.tenantId) return null;
  const u = session.user;
  const ctx = {
    tenantId: Number(u.tenantId),
    branchId: u.branchId ? Number(u.branchId) : null,
    userId: Number(u.id),
    role: u.role,
    tenantSlug: u.tenantSlug,
    tenantName: u.tenantName,
    themeMode: u.themeMode,
    primaryColor: u.primaryColor,
    stockZeroPolicy: u.stockZeroPolicy,
    capabilities: CapabilityRegistry.resolve({
      type: u.tenantType,
      capabilities: u.tenantCapabilities ?? u.capabilities ?? {},
    }),
  };
  enterTenantScope(ctx);
  return ctx;
}

export async function requireAuth() {
  const ctx = await getContext();
  if (!ctx) throw unauthorized();
  return ctx;
}

export function requirePermission(ctx, permission) {
  if (!can(ctx.role, permission)) throw forbidden();
  return ctx;
}

export async function guard(permission) {
  const ctx = await requireAuth();
  return requirePermission(ctx, permission);
}
