import prisma from '@/infrastructure/db/prisma/client';
import { BaseRepository } from '@/infrastructure/db/prisma/base-repository';
import { badRequest } from '@/core/errors';
import { guard } from '@/core/tenancy/context';
import { withErrorHandling } from '@/core/errors';
import { getEntity } from '@/config/entities';

function parsePagination(searchParams) {
  const page = Math.max(Number(searchParams.get('page') || 1) || 1, 1);
  const limit = Math.min(Math.max(Number(searchParams.get('limit') || 25) || 25, 1), 200);
  return { page, limit, skip: (page - 1) * limit, take: limit };
}

function buildWhere(ctx, config, searchParams) {
  const where = { tenantId: ctx.tenantId };
  const q = String(searchParams.get('q') || '').trim();
  if (q && config.searchFields?.length) {
    where.OR = config.searchFields.map((field) => ({ [field]: { contains: q } }));
  }
  for (const [key, value] of searchParams.entries()) {
    if (['q', 'page', 'limit'].includes(key) || value === '' || value === 'all') continue;
    if (config.filters && key in config.filters) {
      where[key] = config.filters[key](value);
    } else if (typeof value === 'string' && ['true', 'false'].includes(value.toLowerCase())) {
      where[key] = value.toLowerCase() === 'true';
    } else if (/^\d+$/.test(value)) {
      where[key] = Number(value);
    } else {
      where[key] = value;
    }
  }
  return where;
}

export function createCrudHandlers(config, overrides = {}) {
  const repo = new BaseRepository(config.model);

  const GET = withErrorHandling(async (req) => {
    const ctx = await guard(config.permissions.read);
    const { searchParams } = new URL(req.url);
    const { page, limit, skip, take } = parsePagination(searchParams);
    const where = buildWhere(ctx, config, searchParams);

    if (overrides.list) {
      return Response.json(await overrides.list(ctx, { where, page, limit, skip, take, searchParams }));
    }

    const [items, total] = await Promise.all([
      repo.delegate.findMany({
        where,
        include: config.include,
        orderBy: config.defaultOrder ?? { createdAt: 'desc' },
        skip,
        take,
      }),
      repo.delegate.count({ where }),
    ]);
    return Response.json({ items, total, page, limit });
  });

  const POST = withErrorHandling(async (req) => {
    const ctx = await guard(config.permissions.create);
    const body = await req.json().catch(() => {
      throw badRequest('JSON inválido');
    });
    if (overrides.create) {
      return Response.json({ item: await overrides.create(ctx, body) }, { status: 201 });
    }
    const data = config.schema.parse(body);
    const item = await repo.create(ctx, { data, include: config.include });
    return Response.json({ item }, { status: 201 });
  });

  const GET_ONE = withErrorHandling(async (_req, { params }) => {
    const ctx = await guard(config.permissions.read);
    const { id } = await params;
    if (overrides.getOne) return Response.json({ item: await overrides.getOne(ctx, id) });
    const item = await repo.findOrThrow(ctx, { id: Number(id) }, { include: config.include });
    return Response.json({ item });
  });

  const PATCH = withErrorHandling(async (req, { params }) => {
    const ctx = await guard(config.permissions.update);
    const { id } = await params;
    const body = await req.json().catch(() => {
      throw badRequest('JSON inválido');
    });
    if (overrides.update) {
      return Response.json({ item: await overrides.update(ctx, id, body) });
    }
    const data = config.schema.partial().parse(body);
    const item = await repo.update(ctx, { where: { id: Number(id) }, data, include: config.include });
    return Response.json({ item });
  });

  const DELETE = withErrorHandling(async (_req, { params }) => {
    const ctx = await guard(config.permissions.delete);
    const { id } = await params;
    if (overrides.delete) return Response.json({ ok: await overrides.delete(ctx, id) });
    await repo.delete(ctx, { id: Number(id) });
    return Response.json({ ok: true });
  });

  return { GET, POST, GET_ONE, PATCH, DELETE };
}

export function entityRoutes(entityKey, overrides = {}) {
  return createCrudHandlers(getEntity(entityKey), overrides);
}
