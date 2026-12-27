import { entityRoutes } from '@/infrastructure/http/crud-factory';
import { updateProduct } from '@/application/catalog/catalog-service';

export const { GET_ONE: GET, PATCH, DELETE } = entityRoutes('products', { update: updateProduct });
