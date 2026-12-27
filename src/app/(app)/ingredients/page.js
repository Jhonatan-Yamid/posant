import EntityPage from '@/ui/EntityPage';

export default function IngredientsPage() {
  return <EntityPage entityKey="ingredients" optionSets={{ providerId: 'dynamic' }} />;
}
