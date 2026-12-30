import EntityPage from '@/ui/EntityPage';

export default function ProductsPage() {
  return (
    <EntityPage
      entityKey="products"
      optionSets={{ categoryId: 'dynamic', inventoryCategoryId: 'dynamic' }}
      extraPanel={{ enabled: true, label: 'Receta / Ingredientes' }}
    />
  );
}
