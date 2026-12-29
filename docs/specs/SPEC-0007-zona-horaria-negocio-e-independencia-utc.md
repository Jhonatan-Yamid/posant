# SPEC-0007 — Zona horaria de negocio explícita (`APP_TIMEZONE`) e independencia de la zona del servidor

- **Estado**: IMPLEMENTED
- **Fecha**: 2026-12-29
- **Supersedes**: complementa `SPEC-0006` (el día operativo 05:00–05:00 pasa de «hora local del proceso» a «hora de `APP_TIMEZONE`»)
- **Superseded by**: —
- **Fuente de verdad vigente**: `MANIFEST.md` (esta spec documenta intención, decisión e historial; si difieren, gana `MANIFEST.md`)

## Contexto y problema

1. El despliegue en Vercel no permite definir `TZ` (nombre reservado por la plataforma) y sus funciones serverless corren en **UTC**. La programación del cierre sí puede dispararse a las 05:00 de Colombia mediante **Vercel Schedules** (`vercel.json` → `schedules` con `timezone: "America/Bogota"`, `POST` por defecto y header `Authorization: Bearer <CRON_SECRET>`), pero dentro de la función el código calculaba horas con métodos locales del proceso (`getHours()`, `setHours()`, `new Date('YYYY-MM-DDTHH:mm')`).
2. Consecuencias en UTC: las «05:00» caían a las **00:00 de Colombia**, el cierre automático cerraba sesiones a medianoche, los reportes agrupaban ventas de madrugada en el día equivocado y el filtro `date` de `/api/sales` filtraba de 19:00 (día anterior) a 18:59 (día elegido).
3. En `/sales` las tarjetas de totales siempre pedían `/api/sales/today` (sin `date`), por lo que al elegir otra fecha no coincidían con el listado; además `SalesScreen` usaba `new Date().toISOString().slice(0, 10)` (fecha UTC), mostrando «mañana» en Colombia desde las 19:00.

## Alcance

**In scope**
- Helpers de `src/lib/business-day.js` parametrizados por `APP_TIMEZONE` (default `America/Bogota`) usando `Intl.DateTimeFormat` con caché de formateadores y aritmética de fechas por clave `YYYY-MM-DD` (sin depender de `getHours`/`setHours` locales).
- `businessDayKey`, `businessDayStart`, `businessDayEnd`, `localDateKey`, `addDays`, más `businessDayStartFromKey`, `businessDayRangeFromKey` y `addDaysToKey`.
- `report-service.js` usa `businessDayStartFromKey` / claves operativas en `APP_TIMEZONE` para `from`/`to` y rango por defecto.
- `listSales` con `date=YYYY-MM-DD` filtra `[05:00, 05:00+1d)` en `APP_TIMEZONE` (`gte`/`lt`).
- `getDailySalesTotals(ctx, { date, now })` en `sale-service.js` (con `requirePermission(ctx, 'sales:totals')`, scope `tenantId`/`branchId` y `Number(p.amount)` antes de sumar); `GET /api/sales/today` queda como handler delgado con `?date=` opcional (default: día operativo actual).
- `SalesScreen`: fecha inicial local del navegador, `/api/sales/today?date=` sincronizado con el listado e indicador discreto `Día operativo 05:00–05:00`.
- `APP_TIMEZONE` en `.env.example`, `vercel.json` con `$schema` y `requestMethod: "POST"` explícitos.

**Out of scope**
- Cambios de esquema Prisma ni migraciones nuevas.
- Cambiar la zona horaria global de MariaDB/MySQL (Prisma ya intercambia instantes `Date` en UTC).
- Modificar `next.config.mjs` ni la configuración de RBAC, precios, inventario o anulación.

## Decisión de arquitectura y alternativas descartadas

| Decisión | Justificación |
|---|---|
| **Variable `APP_TIMEZONE` (default `America/Bogota`)** | Vercel bloquea `TZ`; un nombre propio no está reservado y permite configurar otro negocio en otra zona sin tocar código. |
| **Cálculo explícito con `Intl.DateTimeFormat(timeZone)`** | Determinista tanto en Vercel (UTC) como en Windows local; no depende del estado de `process.env.TZ` ni de hacks de inicialización en serverless. |
| **Día operativo `05:00–05:00` en `/sales` (Opción A elegida por el usuario)** | Listado, tarjetas de totales, cierre de caja y `/reports` cuentan exactamente las mismas ventas para una fecha dada. |
| **Totales de `/sales` por `getDailySalesTotals` en `sale-service.js`** | Cumple Clean Architecture del `MANIFEST` (cero lógica Prisma en route handlers) y mantiene `sales:totals` exclusivo de `ADMIN`. |

Alternativas descartadas:
- **`TZ=America/Bogota` en Vercel o `process.env.TZ` en runtime**: Vercel reserva `TZ` en el panel y mutar `process.env.TZ` en serverless es frágil/no determinista.
- **Día de calendario 00:00–24:00 en `/sales` (Opción B)**: descartada por el usuario porque desalineaba listado/totales de `/sales` respecto al cierre de caja y `/reports`.
- **Forzar `TZ` cambiando la zona horaria de MySQL**: innecesario; las comparaciones de Prisma usan instantes UTC.

## Impacto en `MANIFEST.md`

Aplicado **antes** de escribir código en §1, §3, §4, §5 y §6 (ítem 16).

## Diseño de implementación

- `src/lib/business-day.js`: `APP_TIMEZONE` vía `process.env.APP_TIMEZONE || 'America/Bogota'`; `Intl.DateTimeFormat('en-US', { timeZone, ... hourCycle: 'h23' })` cacheado por zona; conversión pared↔UTC en dos pasadas de offset (correcta también en zonas con DST, y exacta en Bogotá UTC−5); `addDaysToKey` con `Date.UTC` para sumar días calendario sin fronteras locales.
- `src/application/reports/report-service.js`: `dayStartFromKey` delega en `businessDayStartFromKey`; `dayKeysBetween` itera `addDaysToKey` desde `businessDayKey(start)` hasta `endExclusive`.
- `src/application/sales/sale-service.js`: `listSales` valida `date` con `isDateKey` (`400` si es inválida) y usa `businessDayRangeFromKey(date)`; `getDailySalesTotals(ctx, { date, now })` valida `YYYY-MM-DD` (`400` si es inválida), calcula totales `PAID` del rango `[start, endExclusive)` y devuelve `{ count, total, byMethod }` (misma forma que antes).
- `src/app/api/sales/today/route.js`: `guard('sales:totals')` -> `getDailySalesTotals(ctx, { date })` -> `Response.json`.
- `src/ui/sales/SalesScreen.js`: `localTodayKey()` con `getFullYear/getMonth/getDate` del navegador; fetch simultáneo a `/api/sales?date=` y `/api/sales/today?date=`.

## Criterios de aceptación

1. Los helpers de día operativo producen los mismos instantes UTC (ej. `2026-12-28T03:30:00-05:00` → clave `2026-12-27`, inicio `2026-12-27T10:00:00.000Z`, fin `2026-12-28T10:00:00.000Z`) aunque el proceso corra con `TZ=UTC` o `TZ=Pacific/Kiritimati`.
2. `GET /api/sales?date=YYYY-MM-DD` y `GET /api/sales/today?date=YYYY-MM-DD` cubren exactamente las ventas del día operativo de esa fecha (incluyendo 00:00–05:00 atribuidas al día anterior y excluyendo las posteriores a las 05:00 siguientes); `date` inválida en totales devuelve `400`; `WORKER` sigue recibiendo `403` en totales.
3. En `SalesScreen` las 4 tarjetas cambian al cambiar la fecha del calendario y el estado inicial de fecha no salta de día después de las 19:00 en Colombia.
4. Pasan `npm run lint`, `npm run build`, `npm test` (también con `TZ=UTC`), `npm run test:integration` y `npm run test:smoke`.

## Historial

| Fecha | Cambio | Estado |
|---|---|---|
| 2026-12-29 | Spec aprobada: usuario eligió Opción A (día operativo 05:00–05:00 en `APP_TIMEZONE` para listado y totales de `/sales`) tras confirmar que Vercel reserva `TZ` y Schedules corre con `timezone: "America/Bogota"` | APPROVED |
| 2026-12-29 | Implementada y verificada: `lint` OK, `build` OK (45/45 páginas), unit 18/18 (también con `TZ=UTC` y procesos hijo en `UTC`/`Pacific/Kiritimati`/`America/Bogota`), integración 21/21 y smoke 6/6 contra servidor `next start` corriendo con `TZ=UTC` | IMPLEMENTED |
