import { redirect } from 'next/navigation';
import { getContext } from '@/core/tenancy/context';

export default async function Home() {
  const ctx = await getContext();
  redirect(ctx ? '/pos' : '/login');
}
