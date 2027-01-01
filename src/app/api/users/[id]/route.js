import { entityRoutes } from '@/infrastructure/http/crud-factory';
import { getUser, updateUser, deactivateUser } from '@/application/users/user-management';

export const { GET: GET_ONE, PATCH, DELETE } = entityRoutes('users', {
  getOne: getUser,
  update: updateUser,
  delete: deactivateUser,
});
