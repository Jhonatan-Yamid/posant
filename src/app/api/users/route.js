import { entityRoutes } from '@/infrastructure/http/crud-factory';
import { createUser, listUsers } from '@/application/users/user-management';

export const { GET, POST } = entityRoutes('users', { list: listUsers, create: createUser });
