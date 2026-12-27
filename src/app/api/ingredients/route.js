import { entityRoutes } from '@/infrastructure/http/crud-factory';
import { createIngredient } from '@/application/catalog/catalog-service';

export const { GET, POST } = entityRoutes('ingredients', { create: createIngredient });
