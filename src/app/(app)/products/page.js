import EntityPage from '@/ui/EntityPage';

export default function ProductsPage() {
  return <EntityPage entityKey="products" extraPanel={{ enabled: true, label: 'Receta / Ingredientes' }} />;
}
