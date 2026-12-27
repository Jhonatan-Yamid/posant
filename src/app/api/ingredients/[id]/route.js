import { entityRoutes } from '@/infrastructure/http/crud-factory';

export const { GET_ONE: GET, PATCH, DELETE } = entityRoutes('ingredients');
