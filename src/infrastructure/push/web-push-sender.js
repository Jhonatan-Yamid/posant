import { setVapidDetails, sendNotification } from 'web-push';
import { badRequest } from '@/core/errors';
import prisma from '@/infrastructure/db/prisma/client';

export function getVapidConfig() {
  const publicKey = String(process.env.VAPID_PUBLIC_KEY ?? '').trim();
  const privateKey = String(process.env.VAPID_PRIVATE_KEY ?? '').trim();
  const subject = String(process.env.VAPID_SUBJECT ?? '').trim() || 'mailto:admin@posant.demo';
  if (!publicKey || !privateKey) return null;
  return { publicKey, privateKey, subject };
}

function setupWebPush() {
  const config = getVapidConfig();
  if (!config) throw badRequest('Notificaciones push no configuradas en el servidor (VAPID)');
  setVapidDetails(config.subject, config.publicKey, config.privateKey);
  return config;
}

const DEAD_STATUSES = new Set([404, 410]);

// Envía el payload a todas las suscripciones del tenant y depura endpoints caídos.
export async function sendPushToTenant(tenantId, payload) {
  setupWebPush();
  const subscriptions = await prisma.subscription.findMany({ where: { tenantId } });
  const body = JSON.stringify({
    title: String(payload.title ?? '').trim(),
    body: String(payload.body ?? '').trim(),
    url: String(payload.url ?? '/').trim() || '/',
  });
  const deadIds = [];
  let sent = 0;
  let failed = 0;

  await Promise.all(subscriptions.map(async (sub) => {
    try {
      await sendNotification(
        {
          endpoint: sub.endpoint,
          expirationTime: sub.expirationTime ? Math.floor(sub.expirationTime.getTime() / 1000) : null,
          keys: JSON.parse(sub.keys),
        },
        body
      );
      sent += 1;
    } catch (error) {
      const status = error?.statusCode ?? error?.status;
      if (DEAD_STATUSES.has(status)) deadIds.push(sub.id);
      failed += 1;
    }
  }));

  if (deadIds.length) {
    await prisma.subscription.deleteMany({ where: { tenantId, id: { in: deadIds } } });
  }
  return { sent, failed, removed: deadIds.length, subscribers: subscriptions.length };
}
