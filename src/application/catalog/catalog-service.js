import { z } from 'zod';
import prisma from '@/infrastructure/db/prisma/client';
import { badRequest, conflict, notFound } from '@/core/errors';
import { productSchema, ingredientSchema } from '@/config/schemas';

export { productSchema, ingredientSchema };

async function validateCategory(tx, ctx, categoryId) {
  const category = await tx.category.findFirst({
    where: { id: Number(categoryId), tenantId: ctx.tenantId },
    select: { id: true },
  });
  if (!category) throw badRequest('La categoría seleccionada no pertenece a esta empresa');
  return category.id;
}

async function validateRecipe(tx, ctx, recipe = []) {
  if (!recipe.length) return [];
  const ids = [...new Set(recipe.map((r) => r.ingredientId))];
  const found = await tx.ingredient.count({ where: { tenantId: ctx.tenantId, id: { in: ids } } });
  if (found !== ids.length) throw badRequest('Algún ingrediente de la receta no pertenece a este tenant');
  return recipe;
}

export async function createProduct(ctx, raw) {
  const { ingredients, ...data } = productSchema.parse(raw);
  return prisma.$transaction(async (tx) => {
    if (data.barcode) {
      const dup = await tx.product.findFirst({ where: { tenantId: ctx.tenantId, barcode: data.barcode } });
      if (dup) throw conflict('El código de barras ya existe en este tenant');
    }
    const categoryId = await validateCategory(tx, ctx, data.categoryId);
    const recipe = await validateRecipe(tx, ctx, ingredients);
    return tx.product.create({
      data: {
        ...data,
        categoryId,
        tenantId: ctx.tenantId,
        ingredients: {
          create: recipe.map((r) => ({
            tenantId: ctx.tenantId,
            ingredientId: r.ingredientId,
            quantity: r.quantity,
          })),
        },
      },
      include: { category: true, ingredients: { include: { ingredient: true } } },
    });
  });
}

export async function updateProduct(ctx, id, raw) {
  const { ingredients, ...data } = productSchema.partial().parse(raw);
  return prisma.$transaction(async (tx) => {
    const existing = await tx.product.findFirst({ where: { id: Number(id), tenantId: ctx.tenantId } });
    if (!existing) throw notFound('Producto no encontrado');
    if (data.barcode && data.barcode !== existing.barcode) {
      const dup = await tx.product.findFirst({
        where: { tenantId: ctx.tenantId, barcode: data.barcode, id: { not: existing.id } },
      });
      if (dup) throw conflict('El código de barras ya existe en este tenant');
    }
    if (data.categoryId !== undefined) data.categoryId = await validateCategory(tx, ctx, data.categoryId);
    if (ingredients) {
      const recipe = await validateRecipe(tx, ctx, ingredients);
      await tx.productIngredient.deleteMany({ where: { productId: existing.id, tenantId: ctx.tenantId } });
      await tx.productIngredient.createMany({
        data: recipe.map((r) => ({
          tenantId: ctx.tenantId,
          productId: existing.id,
          ingredientId: r.ingredientId,
          quantity: r.quantity,
        })),
      });
    }
    return tx.product.update({
      where: { id: existing.id },
      data,
      include: { category: true, ingredients: { include: { ingredient: true } } },
    });
  });
}

export async function createIngredient(ctx, raw) {
  const data = ingredientSchema.parse(raw);
  if (data.providerId) {
    const provider = await prisma.provider.findFirst({
      where: { id: data.providerId, tenantId: ctx.tenantId },
    });
    if (!provider) throw badRequest('Proveedor no válido para este tenant');
  }
  return prisma.ingredient.create({ data: { ...data, tenantId: ctx.tenantId } });
}
