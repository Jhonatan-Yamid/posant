import { entityRoutes } from '@/infrastructure/http/crud-factory';

export const { GET: GET_ONE, PATCH, DELETE } = entityRoutes('inventoryCategories');
