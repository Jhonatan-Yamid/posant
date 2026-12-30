# SPEC-0012 — Kardex agrupado para actualizaciones masivas y filtros superiores

- **Estado**: IMPLEMENTED
- **Fecha**: 2026-12-30
- **Supersedes**: `MANIFEST.md` §5 sobre listado plano del Kardex (`SPEC-0010`)
- **Superseded by**: —
- **Fuente de verdad vigente**: `MANIFEST.md` (esta spec documenta intención, decisión e historial; si difieren, gana `MANIFEST.md`)

## Contexto y problema

1. `GET /api/inventory/movements` devuelve un renglón por `InventoryMovement`; una actualización masiva (`POST /api/inventory/bulk-adjust`) genera tantos renglones como ítems, lo que inunda el Kardex.
2. No hay forma de filtrar el Kardex por fecha, tipo de movimiento ni producto/ingrediente sin cargar y revisar manualmente la lista.

## Decisiones confirmadas con el usuario

- **Agrupación en el listado**: solo las actualizaciones masivas (`reference: BULK_ADJUST:*`, con `groupId` compartido) se colapsan en **un renglón** con título que agrupa la operación (motivo p. ej. «Conteo de inventario»), autor, hora y contador de ítems. Al hacer clic se abre el log completo con cada ítem actualizado (ya existente en `GET /api/inventory/movements/[id]/detail`). El resto de movimientos se mantienen ítem por ítem.
- **Filtro superior**: rango de fechas (`Desde`/`Hasta`), tipo (`ADJUSTMENT`, `SALE_DEDUCTION`, `SALE_REVERSAL`, `PURCHASE_IN`, `WASTE`, `RETURN`, `Actualización masiva`) y búsqueda libre por producto/ingrediente, usuario o referencia. Las fechas se interpretan en `APP_TIMEZONE`. Un grupo masivo aparece si algún ítem del grupo coincide; su detalle muestra el grupo completo.

## Diseño técnico

- `src/lib/business-day.js`: `calendarDayRangeFromKey(key)` devuelve inicio (00:00) y fin exclusivo (00:00 del día siguiente) en `APP_TIMEZONE`, sin depender de `TZ`.
- `src/application/inventory/inventory-service.js`: `getMovements` acepta `q`, `type`, `from`, `to`, `page`, `limit`; construye `where` con scope `tenantId`/`branchId`, rango `createdAt` y filtros sobre `reference`/`type`/`createdBy.username`/nombre de producto o ingrediente (resuelto en el mismo tenant); agrupa las filas `BULK_ADJUST:*` por `groupId`/`reference` en un helper puro `groupMovementRows` exportable para pruebas, conservando `id` representativo, `title`, `itemCount`, `isGroup: true`, `type`, `userName`, `createdAt`, `delta` y `targetName` resumido; devuelve `{ items, total, page, limit }` sobre filas agrupadas.
- `src/ui/inventory/InventoryScreen.js`: barra de filtros sobre la pestaña Kardex, render del renglón agrupado con título y contador (`N ítems · admin · hora`), reutilización de `openDetail` y modal de log existente.

## Criterios de aceptación

- Una actualización masiva de N ítems aparece como **un** renglón en Kardex con título y contador; al abrirlo se ven los N ítems con deltas rojo/verde y `antes → después`.
- Filtros por fecha (`APP_TIMEZONE`), tipo (`SALE_DEDUCTION`, `ADJUSTMENT`, masiva, etc.) y nombre de producto/ingrediente funcionan combinados y con «Limpiar».
- `npm run lint`, `npm run build`, `npm test`, `npm run test:integration`, `npm run test:smoke` en verde y verificación en navegador.

## Historial

- 2026-12-30: APPROVED. Usuario solicita colapsar actualizaciones masivas en un renglón con título agrupador y añadir filtro superior por fecha, tipo y producto/ingrediente.
- 2026-12-30: IMPLEMENTED. `calendarDayRangeFromKey`, `groupMovementRows`, `getMovements` con filtros y `InventoryScreen` con barra de filtros; verificación completa (`lint`, `build`, `npm test` 29/29, `test:integration` 30/30, `test:smoke` 6/6) y comprobación en navegador del renglón agrupado («Conteo de inventario · 2 ítems»), detalle con los 2 ítems y filtros combinados.
