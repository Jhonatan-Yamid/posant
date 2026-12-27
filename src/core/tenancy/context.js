import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { forbidden, unauthorized } from '@/core/errors';
import { can } from '@/config/permissions';
import CapabilityRegistry from '@/modules/registry/capability-registry';
import { enterTenantScope } from '@/infrastructure/db/prisma/tenant-guard';

export async function getContext() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return null;
  const u = session.user;

  // Platform plane: SUPERADMIN has no tenant scope and never enters enterTenantScope().
  if (u.role === 'SUPERADMIN') {
    return {
      userId: Number(u.id),
      role: 'SUPERADMIN',
      tenantId: null,
      branchId: null,
      platformSecretVerified: Boolean(u.platformSecretVerified),
    };
  }

  if (!u.tenantId) return null;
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

export async function requireSuperAdmin() {
  const ctx = await requireAuth();
  if (ctx.role !== 'SUPERADMIN' || !can(ctx.role, 'platform:manage')) {
    throw forbidden('Acceso exclusivo del superadministrador de plataforma');
  }
  if (process.env.PLATFORM_PANEL_SECRET && !ctx.platformSecretVerified) {
    throw forbidden('Secreto de plataforma requerido');
  }
  return ctx;
}
