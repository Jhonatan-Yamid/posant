import prisma from '@/infrastructure/db/prisma/client';
import { notFound } from '@/core/errors';
import { sendPushToTenant } from '@/infrastructure/push/web-push-sender';
import { advanceWeeklyUntilFuture } from './alert-schedule';

async function dispatchAlert(alert, now = new Date()) {
  const delivery = await sendPushToTenant(alert.tenantId, {
    title: alert.title,
    body: alert.description,
    url: '/',
  });
  const nextAlertTime = alert.repeatWeekly
    ? advanceWeeklyUntilFuture(alert.alertTime, now)
    : null;
  await prisma.alert.update({
    where: { id: alert.id, tenantId: alert.tenantId },
    data: {
      lastSentAt: now,
      ...(nextAlertTime ? { alertTime: nextAlertTime } : {}),
    },
  });
  return { alertId: alert.id, title: alert.title, ...delivery, nextAlertTime };
}

export async function sendAlertNow(ctx, id, now = new Date()) {
  const alert = await prisma.alert.findFirst({
    where: { id: Number(id), tenantId: ctx.tenantId },
  });
  if (!alert) throw notFound('Alerta no encontrada');
  return dispatchAlert(alert, now);
}

// Envía alertas activas vencidas una sola vez por ocurrencia (lastSentAt < alertTime).
export async function sendDueAlerts(now = new Date()) {
  const due = await prisma.alert.findMany({
    where: {
      isActive: true,
      alertTime: { lte: now },
      OR: [{ lastSentAt: null }, { lastSentAt: { lt: now } }],
    },
    orderBy: { alertTime: 'asc' },
  });
  const results = [];
  for (const alert of due) {
    // Una alerta ya enviada para esta ocurrencia no se reenvía: lastSentAt >= alertTime.
    if (alert.lastSentAt && alert.lastSentAt >= alert.alertTime) continue;
    try {
      results.push(await dispatchAlert(alert, now));
    } catch (error) {
      console.error(`[POSANT] No se pudo enviar la alerta ${alert.id}:`, error.message);
      results.push({ alertId: alert.id, title: alert.title, error: error.message });
    }
  }
  return { processed: results.length, results };
}
