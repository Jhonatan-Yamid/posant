import { entityRoutes } from '@/infrastructure/http/crud-factory';
import { getProviderDetail } from '@/application/providers/provider-service';

export const { GET_ONE: GET, PATCH, DELETE } = entityRoutes('providers', { getOne: getProviderDetail });
