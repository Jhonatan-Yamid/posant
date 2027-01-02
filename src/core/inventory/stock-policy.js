import { randomUUID } from 'node:crypto';
import { badRequest, conflict, notFound } from '@/core/errors';

const round = (n) => Math.round((Number(n) + Number.EPSILON) * 10000) / 10000;

export const inventoryMode = (ctx) => ctx.capabilities?.inventoryMode ?? 'RECIPE_FIRST_ELSE_DIRECT';

export async function assertAdjustableProduct(tx, ctx, productId) {
  if (inventoryMode(ctx) === 'DIRECT_ONLY') return;
  const product = await tx.product.findFirst({
    where: { id: Number(productId), tenantId: ctx.tenantId },
    select: { name: true, hasDirectStock: true, ingredients: { select: { ingredientId: true }, take: 1 } },
  });
  if (product && product.ingredients.length > 0) {
    throw badRequest(`«${product.name}» se compone de ingredientes: ajuste sus ingredientes`);
  }
  if (product && !product.hasDirectStock) {
    throw badRequest(`«${product.name}» no usa stock directo: su control es interno`);
  }
}

/**
 * Applies stock deltas atomically inside an existing Prisma transaction.
 * requirements: [{ targetType: 'INGREDIENT'|'PRODUCT', ingredientId?, productId?, name, unit, required, available }]
 * direction: 'DEDUCT' | 'REVERSE'
 * Returns { movements, warnings } for audit and explicit UI alerts.
 */
export async function applyStockChanges(tx, ctx, requirements, options) {
  const {
    direction = 'DEDUCT',
    policy = ctx.stockZeroPolicy ?? 'BLOCK',
    reference,
    saleId = null,
    movementType,
    groupId = null,
  } = options;

  const warnings = [];
  const movements = [];
  const type =
    movementType ?? (direction === 'REVERSE' ? 'SALE_REVERSAL' : 'SALE_DEDUCTION');

  for (const req of requirements) {
    const required = round(req.required);
    if (required <= 0) continue;
    const available = round(req.available);
    const isIngredient = req.targetType === 'INGREDIENT';
    const target = isIngredient
      ? { ingredientId: req.ingredientId, where: { id: req.ingredientId, tenantId: ctx.tenantId }, delegate: tx.ingredient }
      : { productId: req.productId, where: { id: req.productId, tenantId: ctx.tenantId }, delegate: tx.product };

    let delta;
    if (direction === 'REVERSE') {
      delta = required;
    } else if (available >= required) {
      delta = -required;
    } else if (policy === 'CLAMP_ZERO') {
      delta = -available;
      warnings.push(
        `Stock insuficiente de ${req.name}: se descontaron ${round(available)} ${req.unit} de ${round(required)} ${req.unit} requeridos (tope en 0).`
      );
    } else {
      throw conflict(`Stock insuficiente de ${req.name}`, {
        resource: req.name,
        required,
        available,
        unit: req.unit,
        policy,
      });
    }

    const updateWhere =
      direction === 'DEDUCT'
        ? { ...target.where, stock: { gte: Math.abs(delta) } }
        : target.where;
    const data =
      direction === 'REVERSE'
        ? { stock: { increment: delta } }
        : { stock: { decrement: Math.abs(delta) } };

    const result = await target.delegate.updateMany({ where: updateWhere, data });
    if (result.count !== 1) {
      throw conflict(`Stock insuficiente o recurso no disponible: ${req.name}`, {
        resource: req.name,
        required,
        available,
        policy,
      });
    }

    const stockAfter = round(available + delta);
    const movement = await tx.inventoryMovement.create({
      data: {
        tenantId: ctx.tenantId,
        branchId: ctx.branchId,
        type,
        targetType: isIngredient ? 'INGREDIENT' : 'PRODUCT',
        ingredientId: target.ingredientId ?? null,
        productId: target.productId ?? null,
        saleId,
        createdById: ctx.userId ?? null,
        delta,
        stockAfter,
        groupId,
        reference,
      },
    });
    movements.push(movement);
  }

  return { movements, warnings };
}

export async function adjustStockAtomic(tx, ctx, { targetType, targetId, delta, type = 'ADJUSTMENT', reference, groupId }) {
  const amount = round(delta);
  const isIngredient = targetType === 'INGREDIENT';
  if (!isIngredient) await assertAdjustableProduct(tx, ctx, targetId);
  const delegate = isIngredient ? tx.ingredient : tx.product;
  const where = { id: targetId, tenantId: ctx.tenantId };
  const current = await delegate.findFirst({ where, select: { id: true, stock: true, name: true } });
  if (!current) throw notFound('Recurso no encontrado para ajuste');
  const nextStock = round(current.stock + amount);
  if (nextStock < 0) throw conflict(`El ajuste dejaría stock negativo en ${current.name}`);

  await delegate.update({ where: { id: current.id }, data: { stock: nextStock } });
  return tx.inventoryMovement.create({
    data: {
      tenantId: ctx.tenantId,
      branchId: ctx.branchId,
      type,
      targetType,
      ingredientId: isIngredient ? targetId : null,
      productId: isIngredient ? null : targetId,
      createdById: ctx.userId ?? null,
      delta: amount,
      stockAfter: nextStock,
      groupId: groupId ?? randomUUID(),
      reference,
    },
  });
}
