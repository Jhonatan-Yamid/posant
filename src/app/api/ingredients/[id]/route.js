import { entityRoutes } from '@/infrastructure/http/crud-factory';
import { updateIngredient } from '@/application/catalog/catalog-service';

export const { GET_ONE: GET, PATCH, DELETE } = entityRoutes('ingredients', { update: updateIngredient });
