import bcrypt from 'bcryptjs';
import { Prisma } from '@prisma/client';
import prisma from '@/infrastructure/db/prisma/client';
import { conflict } from '@/core/errors';
import { platformTenantSchema } from '@/config/schemas';

const ADMIN_SELECT = {
  id: true,
  email: true,
  username: true,
  role: true,
  tenantId: true,
  defaultBranchId: true,
  isActive: true,
};

/**
 * Creates a new Tenant + initial Branch + initial ADMIN User atomically.
 * The only write without an existing tenantId: reserved for requireSuperAdmin().
 */
export async function createTenant(input, superAdminId) {
  const data = platformTenantSchema.parse(input);

  const existingSlug = await prisma.tenant.findUnique({ where: { slug: data.slug }, select: { id: true } });
  if (existingSlug) throw conflict('Ya existe una empresa con ese slug');

  // SUPERADMIN uses tenantId=null; avoid colliding with its email/username under @@unique([tenantId, email]).
  const platformIdentity = await prisma.user.findFirst({
    where: {
      tenantId: null,
      OR: [{ email: data.adminEmail }, { username: data.adminUsername }],
    },
    select: { id: true },
  });
  if (platformIdentity) throw conflict('El correo o usuario del administrador está reservado por la plataforma');

  const password = await bcrypt.hash(data.adminPassword, 10);

  try {
    return await prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: {
          slug: data.slug,
          name: data.name,
          type: data.type,
          nit: data.nit ?? null,
          themeMode: data.themeMode,
          primaryColor: data.primaryColor,
          stockZeroPolicy: data.stockZeroPolicy,
          capabilities: data.capabilities ?? undefined,
          createdById: superAdminId,
        },
      });
      await tx.category.create({
        data: { tenantId: tenant.id, name: 'Adiciones', isAddition: true },
      });
      const branch = await tx.branch.create({
        data: { tenantId: tenant.id, name: data.branchName, address: 'Centro', phone: '' },
      });
      const admin = await tx.user.create({
        data: {
          tenantId: tenant.id,
          defaultBranchId: branch.id,
          email: data.adminEmail,
          username: data.adminUsername,
          password,
          role: 'ADMIN',
        },
        select: ADMIN_SELECT,
      });
      return { tenant, branch, admin };
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw conflict('Ya existe una empresa, correo o usuario con esos datos');
    }
    throw error;
  }
}

export async function listTenants() {
  return prisma.tenant.findMany({
    select: {
      id: true,
      slug: true,
      name: true,
      type: true,
      nit: true,
      themeMode: true,
      stockZeroPolicy: true,
      createdById: true,
      createdAt: true,
      _count: { select: { branches: true, users: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: 200,
  });
}
