import { entityRoutes } from '@/infrastructure/http/crud-factory';
import { createProduct } from '@/application/catalog/catalog-service';

export const { GET, POST } = entityRoutes('products', { create: createProduct });
