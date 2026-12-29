# SPEC-0006 — Caja integrada en Ventas, cierre automático 05:00 y Reportes diarios completos

- **Estado**: IMPLEMENTED
- **Fecha**: 2026-12-28
- **Supersedes**: `SPEC-0004` §5 (solo el hecho de que el POS arranca directo sin apertura de caja); elimina la sección de caja manual y el historial de cierres de `MANIFEST.md` §3/§4/§5
- **Superseded by**: —
- **Fuente de verdad vigente**: `MANIFEST.md` (esta spec documenta intención, decisión e historial; si difieren, gana `MANIFEST.md`)

## Contexto y problema

1. El ítem «Caja» y su pantalla obligaban a cambiar de sección para abrir/cerrar caja y consultar el historial de cierres.
2. El cierre era manual (solo `ADMIN`) y no se correspondía con un día operativo fijo.
3. En Reportes, «Datáfono / Transf.» agrupaba dos métodos y no se mostraba el fondo inicial del día; «Por categoría» solo listaba categorías/productos con ventas y no permitía desplegar los productos de cada categoría; faltaba un reporte por periodos con promedios móviles y detalle de cierre por día.

## Alcance

**In scope**
- Apertura de caja en `/pos` a pantalla completa (`OpenCashGate`) antes de cualquier venta/comanda, permitida a `ADMIN` y `WORKER`, sin botón ni pantalla de cierre.
- `createSale` exige sesión abierta (`409`). Día operativo **05:00–05:00**.
- Cierre automático de las sesiones de días operativos anteriores a las 05:00 vía endpoint protegido `POST /api/cron/close-cash-sessions` (`CRON_SECRET`) y script `npm run cash:close-due` para Windows Task Scheduler, con `declared* = expected*`, `differenceCash = 0`, `closedById = null`, ejecutándose en `runWithTenant` por sesión.
- Eliminación completa de UI/rutas/permisos/capacidades/historial de caja manual: `/cash`, `CashScreen`, `api/cash-sessions/[id]/close`, `?history=true` + `listSessions`, `cash:read`, `cash:close`, `usesCashSession`, ítem `Caja` del nav, icono `Wallet`, y apertura automática del seed. Se conserva la tabla `CashRegisterSession`.
- Reportes: tarjetas con `Fondo inicial`, `Efectivo` (solo ventas), `Datáfono` y `Transferencia` separados; pills de **todas** las categorías activas (incluida `Adiciones`) y **todos** los productos activos con `0 und` / `$0`; sección final `Ventas Diarias` con rango `7/14/30 días / 2 meses`, promedio móvil `3/7/14 días`, KPIs, gráfica combinada barras + línea con tooltip, tabla de detalle con variación y clic por día → cierre del día con fondo inicial.

**Out of scope**
- Cambios en el esquema de `prisma/schema.prisma` ni migraciones destructivas.
- Nuevas dependencias de gráficos (se dibuja SVG propio con tokens CSS).
- ModificarRBAC de reportes (`reports:read` sigue siendo solo `ADMIN`) ni las reglas de inventario, precios o anulación.

## Decisión de arquitectura y alternativas descartadas

| Decisión | Justificación |
|---|---|
| **`OpenCashGate` como `fixed inset-0 z-50` dentro de `/pos`** | Cubre header y `BottomNav` sin tocar el layout global; al abrir caja el POS queda activo y permanente durante el día operativo. |
| **Cierre por cron con `CRON_SECRET` + script local** | El usuario eligió cron/endpoint protegido; el script `npm run cash:close-due` reutiliza el mismo servicio para programarlo en Windows Task Scheduler sin cron externo. |
| **Día operativo 05:00–05:00 en helpers puros** | Las ventas de madrugada se atribuyen al cierre de la sesión abierta el día anterior; la misma lógica rige sesiones, reportes y promedios móviles. |
| **Mapa completo desde `Category`/`Product` + agregación de ventas** | Garantiza `0 und` / `$0` para categorías y productos sin ventas, incluidas `Adiciones` (agregadas desde `SaleProductAddition`, no desde `SaleProduct`), sin duplicar ingresos. |
| **Gráfica SVG propia con `--ok` y `--accent`** | Sin dependencias nuevas, responsive en `360px–430px` y 100% gobernada por tokens de tema. |

Alternativas descartadas:
- **Cierre con `setInterval` en `instrumentation.js`**: se pierde si el proceso no está levantado a las 05:00; el usuario eligió cron/endpoint.
- **Cierre lazy al abrir `/pos` o Reportes**: no cumple la decisión de cron/endpoint protegido.
- **Borrar `CashRegisterSession`**: se perdería el fondo inicial y los esperados necesarios para los cierres diarios de Reportes.
- **Datos de ejemplo en «Ventas Diarias»**: el reporte consume datos reales de `Sale`, `SalePayment` y `CashRegisterSession`.

## Impacto en `MANIFEST.md`

Aplicado **antes** de escribir código en §1, §2, §3, §4, §5 y §6 (ítem 15).

## Diseño de implementación

- `src/lib/business-day.js`: `BUSINESS_DAY_START_HOUR = 5`, `localDateKey`, `addDays`, `businessDayStart`, `businessDayEnd`, `businessDayKey`, `movingAverage(values, window)`, `variationPercent(current, previous)`.
- `src/core/cash/expected-totals.js`: `expectedTotalsFromSales(openingCash, sales)` compartido por `recalculateCashSession` y `closeDueSessions` (evita acoplar el cron al pipeline de ventas/auth).
- `src/application/cash/cash-session-service.js`: `getCurrentSession`, `openSession`, `closeDueSessions({ now })` (sin `closeSession` ni `listSessions`).
- `src/app/api/cron/close-cash-sessions/route.js`: valida `Authorization: Bearer <CRON_SECRET>` (401 si falta o no coincide) -> `closeDueSessions()`.
- `scripts/close-due-cash.mjs` + script `cash:close-due` en `package.json` + `CRON_SECRET` en `.env.example`.
- `src/application/sales/sale-service.js`: `createSale` lanza `conflict('Debe abrir caja antes de crear ventas')` si no hay sesión activa.
- `src/application/reports/report-service.js`: `getSalesReport` devuelve `{ mode, totals (con openingCash), series, byCategory (con products), dailyReport }`.
- `src/ui/pos/PosScreen.js`: `OpenCashGate` + recarga de sesión si la venta devuelve 409 por caja cerrada.
- `src/ui/reports/ReportsScreen.js`: tarjetas, pills + tabla de productos, y sección `Ventas Diarias` con `SalesTrendChart` SVG y detalle de cierre por día.

## Criterios de aceptación

1. Sin sesión abierta, `/pos` muestra solo la pantalla de apertura con fondo inicial; `WORKER` y `ADMIN` pueden abrir; después el POS funciona sin botón de cerrar; `/cash`, `cash:read`, `cash:close` y el historial no existen.
2. Sin sesión abierta, `POST /api/sales` -> `409`; con sesión abierta funciona y asocia `cashSessionId`.
3. `POST /api/cron/close-cash-sessions` sin `CRON_SECRET` -> `401`; con secreto cierra sesiones de días operativos anteriores con `declared* = expected*` y `differenceCash = 0`; `npm run cash:close-due` hace lo mismo.
4. Reportes muestran Fondo inicial, Efectivo, Datáfono y Transferencia separados; pills de todas las categorías (incluida `Adiciones`) y todos los productos con `0 und`/`$0` cuando corresponda.
5. «Ventas Diarias» recalcula KPIs, gráfica y tabla al cambiar rango y promedio móvil; el clic en un día muestra el cierre con su fondo inicial; sin promedio móvil se muestra `-`.
6. UI móvil `360px–430px` sin scroll horizontal, controles `>=44px`, solo tokens de tema; pasan `lint`, `build`, `npm test`, `test:integration` y `test:smoke`.

## Verificación

`npm run lint`, `npm run build`, `npm test`, `npm run test:integration`, `npm run test:smoke` y navegador en `/pos` y `/reports` a 360–430px.

## Historial

| Fecha | Cambio | Estado |
|---|---|---|
| 2026-12-28 | Spec aprobada tras confirmar apertura en Ventas, cierre 05:00 por cron protegido, día operativo 05:00–05:00, script local, mapa completo con adiciones y 0, y diseño de «Ventas Diarias» | APPROVED |
| 2026-12-28 | Implementación completa: `OpenCashGate`, `closeDueSessions` + cron/script, eliminación de caja manual, reportes con focos/métodos separados, mapa completo y «Ventas Diarias»; verificado con `lint`, `build`, `npm test` (16/16), `test:integration` (20/20), `test:smoke` (6/6) y navegador en `/pos` y `/reports` | IMPLEMENTED |
