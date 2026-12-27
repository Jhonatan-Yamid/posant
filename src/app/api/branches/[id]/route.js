import { entityRoutes } from '@/infrastructure/http/crud-factory';
import { getBranch, updateBranch } from '@/application/branches/branch-management';

export const { GET: GET_ONE, PATCH, DELETE } = entityRoutes('branches', {
  getOne: getBranch,
  update: updateBranch,
});
