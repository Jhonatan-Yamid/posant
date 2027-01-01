import { AsyncLocalStorage } from 'node:async_hooks';
import { forbidden } from '@/core/errors';

// Defense-in-depth tenant isolation enforced at the Prisma query boundary.
// Business services still scope explicitly via BaseRepository / ctx.tenantId.
export const TENANT_SCOPED_MODELS = new Set([
  'Branch', 'User', 'Category', 'Game', 'Provider', 'ProviderProduct', 'ProviderMovement',
  'Ingredient', 'Product', 'ProductIngredient', 'PriceDraftBatch', 'ProductPriceDraft',
  'PriceHistory', 'InventoryMovement', 'CashRegisterSession', 'Sale', 'SalePayment',
  'SaleProduct', 'SaleProductAddition', 'Alert', 'Subscription', 'InventoryDisplayOrder',
]);

export const BRANCH_SCOPED_MODELS = new Set(['InventoryMovement', 'CashRegisterSession', 'Sale']);

const WHERE_INPUT_OPS = new Set([
  'findMany', 'findFirst', 'findFirstOrThrow', 'count', 'aggregate', 'groupBy',
  'updateMany', 'deleteMany',
]);
const UNIQUE_WHERE_OPS = new Set(['findUnique', 'findUniqueOrThrow', 'update', 'delete']);

const scopeStorage = new AsyncLocalStorage();

export function currentTenantScope() {
  return scopeStorage.getStore() ?? null;
}

// Uses enterWith so the active request's subsequent async continuations inherit scope
// without requiring every service to be wrapped explicitly.
export function enterTenantScope(ctx) {
  if (ctx?.tenantId) {
    scopeStorage.enterWith({
      tenantId: Number(ctx.tenantId),
      branchId: ctx.branchId ? Number(ctx.branchId) : null,
    });
  }
}

export function runWithTenant(ctx, fn) {
  const scope = ctx?.tenantId
    ? { tenantId: Number(ctx.tenantId), branchId: ctx.branchId ? Number(ctx.branchId) : null }
    : null;
  return scopeStorage.run(scope, fn);
}

function checkField(value, expected, field) {
  if (value == null) return null;
  if (Number(value) !== Number(expected)) {
    throw forbidden(`Acceso entre empresas bloqueado (${field})`);
  }
  return value;
}

/**
 * Validates (and where safe, injects) tenantId / branchId on Prisma query args.
 * Throws 403 when an explicit scope conflicts with the authenticated tenant,
 * or when a unique write has no tenant scope.
 */
export function enforceTenantScope(model, operation, args) {
  const scope = currentTenantScope();
  if (!scope || !TENANT_SCOPED_MODELS.has(model) || !args || typeof args !== 'object') return args;

  const next = { ...args };
  const requiresBranch = BRANCH_SCOPED_MODELS.has(model);

  if (WHERE_INPUT_OPS.has(operation) && next.where && typeof next.where === 'object') {
    next.where = { ...next.where };
    if (next.where.tenantId !== undefined) {
      checkField(next.where.tenantId, scope.tenantId, 'tenantId');
    } else {
      next.where.tenantId = scope.tenantId;
    }
    if (requiresBranch && scope.branchId != null) {
      if (next.where.branchId !== undefined) checkField(next.where.branchId, scope.branchId, 'branchId');
      else next.where.branchId = scope.branchId;
    }
  } else if (UNIQUE_WHERE_OPS.has(operation)) {
    const where = next.where ?? {};
    if (where.tenantId !== undefined) checkField(where.tenantId, scope.tenantId, 'tenantId');
    else if (operation === 'update' || operation === 'delete') {
      throw forbidden('Operación sin ámbito de empresa (tenantId)');
    }
    if (requiresBranch && scope.branchId != null && where.branchId !== undefined) {
      checkField(where.branchId, scope.branchId, 'branchId');
    }
  }

  const checkData = (data) => {
    if (!data || typeof data !== 'object') return data;
    const copy = { ...data };
    if (copy.tenantId !== undefined) checkField(copy.tenantId, scope.tenantId, 'tenantId');
    else if (operation.startsWith('create')) throw forbidden('Creación sin ámbito de empresa (tenantId)');
    if (requiresBranch && scope.branchId != null && copy.branchId !== undefined) {
      checkField(copy.branchId, scope.branchId, 'branchId');
    }
    return copy;
  };

  if (operation === 'create' || operation === 'createMany') {
    next.data = Array.isArray(next.data) ? next.data.map(checkData) : checkData(next.data);
  } else if (operation === 'upsert') {
    next.create = checkData(next.create);
  }

  return next;
}

export default enforceTenantScope;
