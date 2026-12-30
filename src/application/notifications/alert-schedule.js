import { addDays } from '@/lib/business-day';

// Adelanta la alerta en bloques de 7 días conservando día de la semana y hora local
// en APP_TIMEZONE hasta dejarla en el futuro (evita reenvíos en cron atrasado).
export function advanceWeeklyUntilFuture(alertTime, now = new Date()) {
  let next = new Date(alertTime);
  const current = new Date(now);
  let guard = 0;
  while (next.getTime() <= current.getTime() && guard < 500) {
    next = addDays(next, 7);
    guard += 1;
  }
  return next;
}
