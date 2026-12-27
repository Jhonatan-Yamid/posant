import prisma from '@/infrastructure/db/prisma/client';
import { badRequest, notFound } from '@/core/errors';

// Every business model is tenant-scoped; branch-scoped models also require branchId.
export const BRANCH_SCOPED_MODELS = new Set([
  'Sale',
  'CashRegisterSession',
  'InventoryMovement',
]);

export function scopedWhere(ctx, where = {}, { branch = false } = {}) {
  if (!ctx?.tenantId) throw badRequest('Contexto de tenant requerido');
  const scoped = { ...where, tenantId: ctx.tenantId };
  if (branch) {
    if (!ctx.branchId) throw badRequest('Sucursal activa requerida');
    scoped.branchId = ctx.branchId;
  }
  return scoped;
}

export class BaseRepository {
  constructor(model, { branchScoped = false } = {}) {
    this.model = model;
    this.delegate = prisma[model];
    this.branchScoped = branchScoped || BRANCH_SCOPED_MODELS.has(model);
    if (!this.delegate) throw new Error(`Modelo Prisma inválido: ${model}`);
  }

  where(ctx, where = {}) {
    return scopedWhere(ctx, where, { branch: this.branchScoped });
  }

  async findMany(ctx, { where = {}, ...args } = {}) {
    return this.delegate.findMany({ ...args, where: this.where(ctx, where) });
  }

  async count(ctx, where = {}) {
    return this.delegate.count({ where: this.where(ctx, where) });
  }

  async findFirst(ctx, { where = {}, ...args } = {}) {
    return this.delegate.findFirst({ ...args, where: this.where(ctx, where) });
  }

  async findUniqueScoped(ctx, id, { ...args } = {}) {
    const uniqueField = typeof id === 'object' ? id : { id: Number(id) };
    const found = await this.delegate.findFirst({
      ...args,
      where: this.where(ctx, uniqueField),
    });
    return found;
  }

  async findOrThrow(ctx, id, args = {}) {
    const found = await this.findUniqueScoped(ctx, id, args);
    if (!found) throw notFound();
    return found;
  }

  async create(ctx, { data, ...args }) {
    const payload = { ...data, tenantId: ctx.tenantId };
    if (this.branchScoped && payload.branchId === undefined) payload.branchId = ctx.branchId;
    return this.delegate.create({ ...args, data: payload });
  }

  async update(ctx, { where = {}, data, ...args }) {
    const found = await this.findOrThrow(ctx, where);
    const safeData = { ...data };
    delete safeData.tenantId;
    delete safeData.branchId;
    return this.delegate.update({ ...args, where: { id: found.id }, data: safeData });
  }

  async delete(ctx, where = {}) {
    const found = await this.findOrThrow(ctx, where);
    return this.delegate.delete({ where: { id: found.id } });
  }

  async softDelete(ctx, where = {}, field = 'isActive') {
    return this.update(ctx, { where, data: { [field]: false } });
  }
}

export default BaseRepository;
