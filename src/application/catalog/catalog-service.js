import { z } from 'zod';
import prisma from '@/infrastructure/db/prisma/client';
import { badRequest, conflict, notFound } from '@/core/errors';
import { productSchema, ingredientSchema } from '@/config/schemas';
import { calculateRappiPrice } from '@/core/sales/pricing';

export { productSchema, ingredientSchema };

async function rappiMarginPercent(tx, ctx) {
  const tenant = await tx.tenant.findUnique({
    where: { id: ctx.tenantId },
    select: { rappiMarginPercent: true },
  });
  return Number(tenant?.rappiMarginPercent ?? 35);
}

async function validateCategory(tx, ctx, categoryId, { inventory = false } = {}) {
  const category = await tx.category.findFirst({
    where: { id: Number(categoryId), tenantId: ctx.tenantId, ...(inventory ? { isInventory: true } : {}) },
    select: { id: true },
  });
  if (!category) {
    throw badRequest(inventory ? 'La categoría de inventario no pertenece a esta empresa' : 'La categoría seleccionada no pertenece a esta empresa');
  }
  return category.id;
}

async function validateProvider(tx, ctx, providerId) {
  const provider = await tx.provider.findFirst({
    where: { id: Number(providerId), tenantId: ctx.tenantId },
    select: { id: true, name: true },
  });
  if (!provider) throw badRequest('El proveedor de origen no pertenece a esta empresa');
  return provider;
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
    const inventoryCategoryId = data.inventoryCategoryId
      ? await validateCategory(tx, ctx, data.inventoryCategoryId, { inventory: true })
      : null;
    const recipe = await validateRecipe(tx, ctx, ingredients);
    const directStock = recipe.length === 0 && data.hasDirectStock === true;
    if (recipe.length > 0 && data.hasDirectStock) {
      throw badRequest('Un producto con receta no puede marcar stock directo');
    }
    if (recipe.length > 0 && (data.stock > 0 || data.minStock > 0)) {
      throw badRequest('Un producto con receta no puede tener stock propio: ajuste sus ingredientes');
    }
    return tx.product.create({
      data: {
        ...data,
        rappiPrice: calculateRappiPrice(data.price, await rappiMarginPercent(tx, ctx)),
        categoryId,
        inventoryCategoryId,
        hasDirectStock: directStock,
        stock: directStock ? data.stock : 0,
        minStock: directStock ? data.minStock : 0,
        inventoryCategoryId: directStock ? inventoryCategoryId : null,
        tenantId: ctx.tenantId,
        ingredients: {
          create: recipe.map((r) => ({
            tenantId: ctx.tenantId,
            ingredientId: r.ingredientId,
            quantity: r.quantity,
          })),
        },
      },
      include: { category: true, inventoryCategory: true, ingredients: { include: { ingredient: true } } },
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
    if (data.inventoryCategoryId !== undefined) {
      data.inventoryCategoryId = data.inventoryCategoryId
        ? await validateCategory(tx, ctx, data.inventoryCategoryId, { inventory: true })
        : null;
    }
    let recipeLength;
    if (ingredients) {
      const recipe = await validateRecipe(tx, ctx, ingredients);
      recipeLength = recipe.length;
      await tx.productIngredient.deleteMany({ where: { productId: existing.id, tenantId: ctx.tenantId } });
      await tx.productIngredient.createMany({
        data: recipe.map((r) => ({
          tenantId: ctx.tenantId,
          productId: existing.id,
          ingredientId: r.ingredientId,
          quantity: r.quantity,
        })),
      });
    } else {
      recipeLength = await tx.productIngredient.count({ where: { productId: existing.id, tenantId: ctx.tenantId } });
    }
    if (recipeLength > 0 && data.hasDirectStock) {
      throw badRequest('Un producto con receta no puede marcar stock directo');
    }
    const nextDirectStock = recipeLength === 0 && (data.hasDirectStock ?? existing.hasDirectStock);
    const nextStock = data.stock ?? existing.stock;
    const nextMinStock = data.minStock ?? existing.minStock;
    if (recipeLength > 0 && (nextStock > 0 || nextMinStock > 0)) {
      throw badRequest('Un producto con receta no puede tener stock propio: ajuste sus ingredientes');
    }
    data.hasDirectStock = nextDirectStock;
    data.rappiPrice = calculateRappiPrice(data.price ?? existing.price, await rappiMarginPercent(tx, ctx));
    if (!nextDirectStock) {
      data.stock = 0;
      data.minStock = 0;
      data.inventoryCategoryId = null;
    }
    return tx.product.update({
      where: { id: existing.id },
      data,
      include: { category: true, inventoryCategory: true, ingredients: { include: { ingredient: true } } },
    });
  });
}

export async function createIngredient(ctx, raw) {
  const data = ingredientSchema.parse(raw);
  return prisma.$transaction(async (tx) => {
    const categoryId = await validateCategory(tx, ctx, data.categoryId, { inventory: true });
    const provider = await validateProvider(tx, ctx, data.providerId);
    return tx.ingredient.create({
      data: { ...data, categoryId, origin: provider.name, tenantId: ctx.tenantId },
      include: { provider: true, category: true },
    });
  });
}

export async function updateIngredient(ctx, id, raw) {
  const data = ingredientSchema.partial().parse(raw);
  return prisma.$transaction(async (tx) => {
    const existing = await tx.ingredient.findFirst({ where: { id: Number(id), tenantId: ctx.tenantId } });
    if (!existing) throw notFound('Ingrediente no encontrado');
    if (data.categoryId !== undefined) data.categoryId = await validateCategory(tx, ctx, data.categoryId, { inventory: true });
    if (data.providerId !== undefined) {
      const provider = await validateProvider(tx, ctx, data.providerId);
      data.origin = provider.name;
    }
    return tx.ingredient.update({
      where: { id: existing.id },
      data,
      include: { provider: true, category: true },
    });
  });
}
