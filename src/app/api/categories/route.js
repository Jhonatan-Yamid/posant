import { entityRoutes } from '@/infrastructure/http/crud-factory';
import { createCategory } from '@/application/catalog/category-service';

export const { GET, POST } = entityRoutes('categories', { create: createCategory });
