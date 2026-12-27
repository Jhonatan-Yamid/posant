import { entityRoutes } from '@/infrastructure/http/crud-factory';
import { createBranch } from '@/application/branches/branch-management';

export const { GET, POST } = entityRoutes('branches', { create: createBranch });
