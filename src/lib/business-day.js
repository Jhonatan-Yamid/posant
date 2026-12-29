// Día operativo 05:00–05:00: las ventas de madrugada pertenecen al día anterior.
export const BUSINESS_DAY_START_HOUR = 5;

export const localDateKey = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export const addDays = (date, days) => {
  const next = new Date(date.getTime());
  next.setDate(next.getDate() + days);
  return next;
};

export const businessDayStart = (date = new Date()) => {
  const d = date instanceof Date ? new Date(date.getTime()) : new Date(date);
  if (d.getHours() < BUSINESS_DAY_START_HOUR) d.setDate(d.getDate() - 1);
  d.setHours(BUSINESS_DAY_START_HOUR, 0, 0, 0);
  return d;
};

export const businessDayEnd = (date = new Date()) => addDays(businessDayStart(date), 1);

export const businessDayKey = (date = new Date()) => localDateKey(businessDayStart(date));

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
