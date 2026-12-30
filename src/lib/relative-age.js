const DAY_MS = 24 * 60 * 60 * 1000;

export function formatRelativeAge(value, now = Date.now()) {
  if (!value) return '—';
  const time = new Date(value).getTime();
  if (!Number.isFinite(time)) return '—';
  const days = Math.max(0, Math.floor((now - time) / DAY_MS));
  if (days === 0) return '(hoy)';
  if (days === 1) return '(1 día)';
  return `(${days} días)`;
}
