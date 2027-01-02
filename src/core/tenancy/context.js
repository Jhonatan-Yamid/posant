import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { forbidden, unauthorized } from '@/core/errors';
import { can } from '@/config/permissions';
import CapabilityRegistry from '@/modules/registry/capability-registry';
import { enterTenantScope, runWithTenant } from '@/infrastructure/db/prisma/tenant-guard';
import prisma from '@/infrastructure/db/prisma/client';

export async function getContext() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return null;
  const u = session.user;

  // Platform plane: SUPERADMIN has no tenant scope and never enters enterTenantScope().
  // Si la cookie conserva role SUPERADMIN pero ya tiene tenantId, se revalida en la rama tenant.
  if (u.role === 'SUPERADMIN' && !u.tenantId) {
    const dbSuper = await runWithTenant(null, () =>
      prisma.user.findFirst({
        where: { id: Number(u.id), role: 'SUPERADMIN', isActive: true },
        select: { id: true },
      })
    );
    if (!dbSuper) return null;
    return {
      userId: Number(u.id),
      role: 'SUPERADMIN',
      tenantId: null,
      branchId: null,
      platformSecretVerified: Boolean(u.platformSecretVerified),
    };
  }

  if (!u.tenantId) return null;

  // Revalida contra BD para invalidar sesiones de usuarios desactivados/eliminados
  // o con rol/capacidades cambiadas, incluso si la cookie JWT sigue vigente.
  const dbUser = await runWithTenant(null, () =>
    prisma.user.findFirst({
      where: { id: Number(u.id), tenantId: Number(u.tenantId), isActive: true },
      select: {
        id: true,
        role: true,
        defaultBranchId: true,
        tenant: {
          select: {
            slug: true,
            name: true,
            type: true,
            themeMode: true,
            primaryColor: true,
            stockZeroPolicy: true,
            capabilities: true,
          },
        },
      },
    })
  );
  if (!dbUser?.tenant) return null;

  const ctx = {
    tenantId: Number(u.tenantId),
    branchId: dbUser.defaultBranchId ? Number(dbUser.defaultBranchId) : (u.branchId ? Number(u.branchId) : null),
    userId: Number(dbUser.id),
    role: dbUser.role,
    tenantSlug: dbUser.tenant.slug,
    tenantName: dbUser.tenant.name,
    themeMode: dbUser.tenant.themeMode,
    primaryColor: dbUser.tenant.primaryColor,
    stockZeroPolicy: dbUser.tenant.stockZeroPolicy,
    capabilities: CapabilityRegistry.resolve({
      type: dbUser.tenant.type,
      capabilities: dbUser.tenant.capabilities ?? {},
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
