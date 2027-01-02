import { redirect } from 'next/navigation';
import { getContext } from '@/core/tenancy/context';
import prisma from '@/infrastructure/db/prisma/client';
import AppShell from '@/ui/layout/AppShell';
import { AppProvider } from '@/ui/layout/AppProvider';
import CapabilityRegistry from '@/modules/registry/capability-registry';

export default async function ProtectedLayout({ children }) {
  const ctx = await getContext();
  if (!ctx) redirect('/login');
  if (ctx.role === 'SUPERADMIN') redirect('/platform');

  const [tenant, user, branches, games] = await Promise.all([
    prisma.tenant.findUnique({
      where: { id: ctx.tenantId },
      select: {
        id: true, name: true, slug: true, type: true, nit: true, address: true, phone: true,
        themeMode: true, primaryColor: true, logoUrl: true, taxPercentage: true,
        stockZeroPolicy: true, capabilities: true, staffDiscountPercent: true, rappiMarginPercent: true,
      },
    }),
    prisma.user.findUnique({
      where: { id: ctx.userId },
      select: { id: true, username: true, email: true, role: true, defaultBranchId: true },
    }),
    prisma.branch.findMany({ where: { tenantId: ctx.tenantId, isActive: true }, orderBy: { name: 'asc' } }),
    prisma.game.findMany({ where: { tenantId: ctx.tenantId }, orderBy: { name: 'asc' } }),
  ]);

  return (
    <AppProvider
      value={{
        ...ctx,
        tenant,
        capabilities: { ...CapabilityRegistry.resolve(tenant), staffDiscountPercent: Number(tenant?.staffDiscountPercent ?? 0) },
        user: user ? { ...user, name: user.username } : { id: ctx.userId, role: ctx.role, name: 'Usuario' },
        branches,
        games,
      }}
    >
      <AppShell user={{ ...ctx, name: user?.username }} tenant={tenant}>
        {children}
      </AppShell>
    </AppProvider>
  );
}
