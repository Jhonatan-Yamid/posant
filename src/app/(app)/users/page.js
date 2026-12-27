import EntityPage from '@/ui/EntityPage';

export default function UsersPage() {
  return <EntityPage entityKey="users" optionSets={{ defaultBranchId: 'dynamic' }} />;
}
