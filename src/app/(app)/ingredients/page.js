import EntityPage from '@/ui/EntityPage';

export default function IngredientsPage() {
  return <EntityPage entityKey="ingredients" optionSets={{ categoryId: 'dynamic', providerId: 'dynamic' }} />;
}
