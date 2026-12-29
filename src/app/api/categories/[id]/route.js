import { entityRoutes } from '@/infrastructure/http/crud-factory';
import { updateCategory, deleteCategory } from '@/application/catalog/category-service';

export const { GET: GET_ONE, PATCH, DELETE } = entityRoutes('categories', {
  update: updateCategory,
  delete: deleteCategory,
});
