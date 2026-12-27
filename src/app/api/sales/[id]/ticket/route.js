import { guard } from '@/core/tenancy/context';
import { withErrorHandling } from '@/core/errors';
import { getSale } from '@/application/sales/sale-service';
import { formatTicket, buildWhatsAppLink } from '@/infrastructure/printers/thermal';
import prisma from '@/infrastructure/db/prisma/client';

export const GET = withErrorHandling(async (req, { params }) => {
  const ctx = await guard('sales:share');
  const { id } = await params;
  const sale = await getSale(ctx, id);
  const [tenant, branch] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: ctx.tenantId } }),
    prisma.branch.findFirst({ where: { id: ctx.branchId, tenantId: ctx.tenantId } }),
  ]);
  const phone = new URL(req.url).searchParams.get('phone') ?? '';
  return Response.json({
    text: formatTicket({ sale, products: sale.products, branch, tenant }),
    whatsappUrl: buildWhatsAppLink({ sale, products: sale.products, branch, tenant, phone }),
  });
});
