import prisma from '@/infrastructure/db/prisma/client';
import { notFound } from '@/core/errors';
import { getEntity } from '@/config/entities';

const config = getEntity('branches');

export async function createBranch(ctx, body) {
  const data = config.schema.parse(body);
  return prisma.branch.create({
    data: { ...data, tenantId: ctx.tenantId },
  });
}

export async function getBranch(ctx, id) {
  const branch = await prisma.branch.findFirst({
    where: { id: Number(id), tenantId: ctx.tenantId },
  });
  if (!branch) throw notFound();
  return branch;
}

export async function updateBranch(ctx, id, body) {
  const existing = await prisma.branch.findFirst({
    where: { id: Number(id), tenantId: ctx.tenantId },
    select: { id: true },
  });
  if (!existing) throw notFound();
  const safeBody = { ...body };
  delete safeBody.tenantId;
  delete safeBody.id;
  const data = config.schema.partial().parse(safeBody);
  return prisma.branch.update({
    where: { id: existing.id, tenantId: ctx.tenantId },
    data,
  });
}
