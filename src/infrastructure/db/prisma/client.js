import { PrismaClient } from '@prisma/client';
import { enforceTenantScope } from './tenant-guard.js';

const globalForPrisma = globalThis;

const base =
  globalForPrisma.__posantPrismaBase ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
  });

export const prisma =
  globalForPrisma.__posantPrisma ??
  base.$extends({
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          return query(enforceTenantScope(model, operation, args));
        },
      },
    },
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.__posantPrismaBase = base;
  globalForPrisma.__posantPrisma = prisma;
}

export default prisma;
