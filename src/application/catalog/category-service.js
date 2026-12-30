import { Prisma } from '@prisma/client';
import prisma from '@/infrastructure/db/prisma/client';
import { conflict, notFound } from '@/core/errors';
import { categorySchema } from '@/config/schemas';

const normalizeName = (name) => String(name).trim().replace(/\s+/g, ' ');

function translateUnique(error) {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    throw conflict('Ya existe una categoría con ese nombre en la empresa');
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
    throw conflict('No se puede eliminar: hay registros asociados');
  }
  throw error;
}

export async function createCategory(ctx, raw) {
  const data = categorySchema.parse(raw);
  const name = normalizeName(data.name);
  try {
    return await prisma.category.create({
      data: { ...data, name, tenantId: ctx.tenantId },
    });
  } catch (error) {
    translateUnique(error);
  }
}

export async function updateCategory(ctx, id, raw) {
  const data = categorySchema.partial().parse(raw);
  const existing = await prisma.category.findFirst({
    where: { id: Number(id), tenantId: ctx.tenantId },
    select: { id: true },
  });
  if (!existing) throw notFound('Categoría no encontrada');
  const next = { ...data };
  if (next.name !== undefined) next.name = normalizeName(next.name);
  try {
    return await prisma.category.update({
      where: { id: existing.id, tenantId: ctx.tenantId },
      data: next,
    });
  } catch (error) {
    translateUnique(error);
  }
}

export async function deleteCategory(ctx, id) {
  const existing = await prisma.category.findFirst({
    where: { id: Number(id), tenantId: ctx.tenantId },
    select: { id: true, _count: { select: { products: true, inventoryProducts: true, ingredients: true } } },
  });
  if (!existing) throw notFound('Categoría no encontrada');
  if (existing._count.products > 0 || existing._count.inventoryProducts > 0 || existing._count.ingredients > 0) {
    throw conflict('No se puede eliminar una categoría con productos o ingredientes asociados; usa baja lógica (isActive)');
  }
  try {
    await prisma.category.delete({ where: { id: existing.id, tenantId: ctx.tenantId } });
  } catch (error) {
    translateUnique(error);
  }
  return true;
}
