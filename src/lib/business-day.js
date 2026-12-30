// Día operativo 05:00–05:00 en APP_TIMEZONE (default America/Bogota): las ventas de madrugada
// pertenecen al día anterior. Nunca usa la zona horaria local del proceso/servidor (Vercel = UTC).
export const BUSINESS_DAY_START_HOUR = 5;
export const DEFAULT_APP_TIMEZONE = 'America/Bogota';

const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const formatterCache = new Map();

export const appTimeZone = () => process.env.APP_TIMEZONE || DEFAULT_APP_TIMEZONE;

function getFormatter(timeZone) {
  let fmt = formatterCache.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    formatterCache.set(timeZone, fmt);
  }
  return fmt;
}

function zonedParts(date, timeZone = appTimeZone()) {
  const d = date instanceof Date ? date : new Date(date);
  const parts = {};
  for (const p of getFormatter(timeZone).formatToParts(d)) {
    if (p.type !== 'literal') parts[p.type] = Number(p.value);
  }
  return {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    hour: parts.hour === 24 ? 0 : parts.hour,
    minute: parts.minute,
    second: parts.second,
  };
}

function offsetMsAt(instant, timeZone) {
  const { year, month, day, hour, minute, second } = zonedParts(instant, timeZone);
  const wallAsUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  return wallAsUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

export function zonedDateTimeToUtc(
  { year, month, day, hour = 0, minute = 0, second = 0, millisecond = 0 },
  timeZone = appTimeZone()
) {
  const wallAsUtc = Date.UTC(year, month - 1, day, hour, minute, second, millisecond);
  let ts = wallAsUtc - offsetMsAt(new Date(wallAsUtc), timeZone);
  ts = wallAsUtc - offsetMsAt(new Date(ts), timeZone);
  return new Date(ts);
}

export const formatDateKey = (year, month, day) =>
  `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

export const isDateKey = (value) => {
  if (typeof value !== 'string') return false;
  const m = DATE_KEY_RE.exec(value);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return dt.getUTCFullYear() === year && dt.getUTCMonth() + 1 === month && dt.getUTCDate() === day;
};

export function parseDateKey(key) {
  const text = String(key ?? '').slice(0, 10);
  if (!isDateKey(text)) throw new RangeError(`Fecha inválida (YYYY-MM-DD): ${key}`);
  const m = DATE_KEY_RE.exec(text);
  return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
}

export const addDaysToKey = (key, days) => {
  const { year, month, day } = parseDateKey(key);
  const d = new Date(Date.UTC(year, month - 1, day + Number(days)));
  return formatDateKey(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
};

export const localDateKey = (date) => {
  const { year, month, day } = zonedParts(date);
  return formatDateKey(year, month, day);
};

export const addDays = (date, days) => {
  const d = date instanceof Date ? date : new Date(date);
  const { year, month, day, hour, minute, second } = zonedParts(d);
  const { year: y, month: m, day: dd } = parseDateKey(addDaysToKey(formatDateKey(year, month, day), days));
  return zonedDateTimeToUtc({ year: y, month: m, day: dd, hour, minute, second, millisecond: d.getUTCMilliseconds() });
};

export function businessDayKey(date = new Date()) {
  const { year, month, day, hour } = zonedParts(date);
  const key = formatDateKey(year, month, day);
  return hour < BUSINESS_DAY_START_HOUR ? addDaysToKey(key, -1) : key;
}

export function businessDayStartFromKey(key) {
  const { year, month, day } = parseDateKey(key);
  return zonedDateTimeToUtc({
    year,
    month,
    day,
    hour: BUSINESS_DAY_START_HOUR,
    minute: 0,
    second: 0,
    millisecond: 0,
  });
}

export const businessDayStart = (date = new Date()) => businessDayStartFromKey(businessDayKey(date));

export const businessDayEnd = (date = new Date()) =>
  businessDayStartFromKey(addDaysToKey(businessDayKey(date), 1));

// Rango de un día civil (00:00–00:00 siguiente) en APP_TIMEZONE para filtros de fecha.
export function calendarDayRangeFromKey(key) {
  const { year, month, day } = parseDateKey(key);
  const start = zonedDateTimeToUtc({ year, month, day, hour: 0, minute: 0, second: 0, millisecond: 0 });
  const { year: y, month: m, day: d } = parseDateKey(addDaysToKey(key, 1));
  const endExclusive = zonedDateTimeToUtc({ year: y, month: m, day: d, hour: 0, minute: 0, second: 0, millisecond: 0 });
  return { start, endExclusive };
}

// Formato YYYY-MM-DDTHH:mm de <input type="datetime-local"> en APP_TIMEZONE.
export function formatDateTimeLocalInAppZone(value) {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const { year, month, day, hour, minute } = zonedParts(d);
  return `${formatDateKey(year, month, day)}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

// Interpreta datetime-local (sin sufijo) como hora local de APP_TIMEZONE; ISO con zona se respeta.
export function parseAlertTime(value) {
  const text = String(value ?? '').trim();
  if (!text) throw new RangeError('Fecha y hora requerida');
  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(text)) {
    const d = new Date(text);
    if (Number.isNaN(d.getTime())) throw new RangeError('Fecha y hora inválida');
    return d;
  }
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(text);
  if (!m) throw new RangeError('Fecha y hora inválida');
  return zonedDateTimeToUtc({
    year: Number(m[1]), month: Number(m[2]), day: Number(m[3]),
    hour: Number(m[4]), minute: Number(m[5]), second: Number(m[6] ?? 0),
  });
}

export function businessDayRangeFromKey(key) {
  const normalized = String(key).slice(0, 10);
  const start = businessDayStartFromKey(normalized);
  const endExclusive = businessDayStartFromKey(addDaysToKey(normalized, 1));
  return { start, endExclusive };
}

export const movingAverage = (values, windowSize) =>
  values.map((_, index) => {
    if (index + 1 < windowSize) return null;
    let sum = 0;
    for (let i = index - windowSize + 1; i <= index; i += 1) sum += Number(values[i] ?? 0);
    return sum / windowSize;
  });

export const variationPercent = (current, previous) => {
  if (current == null || previous == null || previous === 0) return null;
  return ((current - previous) / previous) * 100;
};
