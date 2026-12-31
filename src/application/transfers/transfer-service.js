import { badRequest } from '@/core/errors';
import { extractRecentTransfers } from '@/core/transfers/transfer-parser';
import { getImapConfig, readRecentTransferEmails, testImapConnection } from '@/infrastructure/email/transfer-reader';
import prisma from '@/infrastructure/db/prisma/client';

export async function getRecentTransfers(tenantId, { limit = 5 } = {}) {
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
  if (!getImapConfig(tenant)) {
    throw badRequest('Configure el correo IMAP en Configuración antes de verificar transferencias');
  }
  let messages;
  try {
    messages = await readRecentTransferEmails(tenant, { limit });
  } catch {
    throw badRequest('No se pudo leer el correo IMAP; revise las credenciales y la conexión');
  }
  return extractRecentTransfers(messages, { limit });
}

export async function verifyImapSettings(tenantId) {
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
  if (!getImapConfig(tenant)) {
    throw badRequest('Configure el correo IMAP y guarde antes de probar la conexión');
  }
  return { ok: await testImapConnection(tenant) };
}
