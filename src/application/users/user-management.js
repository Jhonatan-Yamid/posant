import bcrypt from 'bcryptjs';
import { Prisma } from '@prisma/client';
import prisma from '@/infrastructure/db/prisma/client';
import { badRequest, conflict, forbidden, notFound } from '@/core/errors';
import { getEntity } from '@/config/entities';

const USER_SELECT = {
  id: true,
  tenantId: true,
  username: true,
  email: true,
  role: true,
  defaultBranchId: true,
  isActive: true,
  createdAt: true,
  defaultBranch: { select: { id: true, name: true } },
};

const config = getEntity('users');

async function assertBranchInTenant(branchId, tenantId) {
  const branch = await prisma.branch.findFirst({
    where: { id: Number(branchId), tenantId },
    select: { id: true },
  });
  if (!branch) throw badRequest('La sucursal seleccionada no pertenece a esta empresa');
}

async function assertTenantAdminRemains(ctx, existing, next) {
  const willLoseAdmin =
    existing.role === 'ADMIN' && (next.isActive === false || (next.role && next.role !== 'ADMIN'));
  if (!willLoseAdmin) return;
  const activeAdmins = await prisma.user.count({
    where: { tenantId: ctx.tenantId, role: 'ADMIN', isActive: true },
  });
  if (activeAdmins <= 1) {
    throw conflict('No se puede desactivar ni degradar al último administrador activo de la empresa');
  }
}

export async function listUsers(ctx, { where, skip, take }) {
  const [items, total] = await Promise.all([
    prisma.user.findMany({ where, select: USER_SELECT, orderBy: { createdAt: 'desc' }, skip, take }),
    prisma.user.count({ where }),
  ]);
  return { items, total };
}

export async function getUser(ctx, id) {
  const user = await prisma.user.findFirst({
    where: { id: Number(id), tenantId: ctx.tenantId },
    select: USER_SELECT,
  });
  if (!user) throw notFound();
  return user;
}

export async function createUser(ctx, body) {
  const data = config.schema.parse(body);
  if (data.role === 'SUPERADMIN') throw forbidden('No está permitido crear superadministradores desde un tenant');

  if (data.defaultBranchId != null) await assertBranchInTenant(data.defaultBranchId, ctx.tenantId);

  const password = await bcrypt.hash(data.password, 10);
  try {
    return await prisma.user.create({
      data: { ...data, password, tenantId: ctx.tenantId },
      select: USER_SELECT,
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw conflict('Ya existe un usuario con ese correo o nombre de usuario en la empresa');
    }
    throw error;
  }
}

export async function updateUser(ctx, id, body) {
  const existing = await prisma.user.findFirst({
    where: { id: Number(id), tenantId: ctx.tenantId },
    select: { id: true, role: true, isActive: true },
  });
  if (!existing) throw notFound();

  const safeBody = { ...body };
  delete safeBody.tenantId;
  delete safeBody.id;
  if (safeBody.role === 'SUPERADMIN') {
    throw forbidden('No está permitido escalar un usuario a superadministrador');
  }
  // Blank password in edit forms means "keep current password".
  if (safeBody.password === '' || safeBody.password === undefined || safeBody.password === null) {
    delete safeBody.password;
  }
  const data = config.schema.partial().parse(safeBody);
  if (data.defaultBranchId != null) await assertBranchInTenant(data.defaultBranchId, ctx.tenantId);
  await assertTenantAdminRemains(ctx, existing, data);

  if (data.password) data.password = await bcrypt.hash(data.password, 10);

  try {
    return await prisma.user.update({
      where: { id: existing.id, tenantId: ctx.tenantId },
      data,
      select: USER_SELECT,
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw conflict('Ya existe un usuario con ese correo o nombre de usuario en la empresa');
    }
    throw error;
  }
}

export async function deactivateUser(ctx, id) {
  const targetId = Number(id);
  if (targetId === Number(ctx.userId)) throw badRequest('No puedes desactivar tu propio usuario');
  const existing = await prisma.user.findFirst({
    where: { id: targetId, tenantId: ctx.tenantId },
    select: { id: true, role: true, isActive: true },
  });
  if (!existing) throw notFound('Usuario no encontrado');
  if (!existing.isActive) return true;
  await assertTenantAdminRemains(ctx, existing, { role: existing.role, isActive: false });
  await prisma.user.update({ where: { id: existing.id, tenantId: ctx.tenantId }, data: { isActive: false } });
  return true;
}
