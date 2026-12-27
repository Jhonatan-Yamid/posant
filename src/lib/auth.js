import NextAuth from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import bcrypt from 'bcryptjs';
import prisma from '@/infrastructure/db/prisma/client';
import CapabilityRegistry from '@/modules/registry/capability-registry';

export const authOptions = {
  session: { strategy: 'jwt', maxAge: 60 * 60 * 12 },
  pages: { signIn: '/login' },
  providers: [
    CredentialsProvider({
      name: 'POSANT',
      credentials: {
        tenantSlug: { label: 'Empresa', type: 'text' },
        identifier: { label: 'Correo o usuario', type: 'text' },
        password: { label: 'Contraseña', type: 'password' },
      },
      async authorize(credentials) {
        const slug = String(credentials?.tenantSlug ?? '').trim().toLowerCase();
        const identifier = String(credentials?.identifier ?? '').trim().toLowerCase();
        const password = String(credentials?.password ?? '');
        if (!slug || !identifier || !password) return null;

        // Single tenant-scoped lookup; uniqueness enforced by @@unique([tenantId,email|username]).
        const tenant = await prisma.tenant.findUnique({ where: { slug } });
        if (!tenant) return null;

        const user = await prisma.user.findFirst({
          where: {
            tenantId: tenant.id,
            isActive: true,
            OR: [{ email: identifier }, { username: identifier }],
          },
        });
        if (!user) return null;

        const valid = await bcrypt.compare(password, user.password);
        if (!valid) return null;

        const branchId =
          user.defaultBranchId ??
          (await prisma.branch.findFirst({
            where: { tenantId: tenant.id, isActive: true },
            select: { id: true },
          }))?.id ??
          null;

        return {
          id: String(user.id),
          name: user.username,
          email: user.email,
          role: user.role,
          tenantId: tenant.id,
          tenantSlug: tenant.slug,
          tenantName: tenant.name,
          tenantType: tenant.type,
          themeMode: tenant.themeMode,
          primaryColor: tenant.primaryColor,
          stockZeroPolicy: tenant.stockZeroPolicy,
          capabilities: tenant.capabilities ?? {},
          defaultBranchId: branchId,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        Object.assign(token, {
          userId: Number(user.id),
          role: user.role,
          tenantId: user.tenantId,
          tenantSlug: user.tenantSlug,
          tenantName: user.tenantName,
          tenantType: user.tenantType,
          themeMode: user.themeMode,
          primaryColor: user.primaryColor,
          stockZeroPolicy: user.stockZeroPolicy,
          tenantCapabilities: user.capabilities,
          branchId: user.defaultBranchId,
        });
      }
      return token;
    },
    async session({ session, token }) {
      session.user = {
        ...session.user,
        id: token.userId,
        role: token.role,
        tenantId: token.tenantId,
        tenantSlug: token.tenantSlug,
        tenantName: token.tenantName,
        themeMode: token.themeMode,
        primaryColor: token.primaryColor,
        stockZeroPolicy: token.stockZeroPolicy,
        branchId: token.branchId,
        capabilities: CapabilityRegistry.resolve({
          type: token.tenantType,
          capabilities: token.tenantCapabilities,
        }),
      };
      return session;
    },
  },
};

export default NextAuth(authOptions);
