import { redirect } from 'next/navigation';
import { getContext } from '@/core/tenancy/context';
import PlatformScreen from '@/ui/platform/PlatformScreen';

export const metadata = {
  title: 'POSANT · Plataforma',
  robots: { index: false, follow: false },
};

export default async function PlatformPage() {
  const ctx = await getContext();
  if (!ctx) redirect('/login');
  if (ctx.role !== 'SUPERADMIN') redirect('/pos');
  return <PlatformScreen userId={ctx.userId} />;
}
