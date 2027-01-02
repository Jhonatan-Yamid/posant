# SPEC-0026 — Precio Rappi calculado, nunca editable desde la app

- **Estado**: IMPLEMENTED
- **Fecha**: 2027-01-02
- **Supersedes**: regla previa de `MANIFEST.md` §4 «Precios» (edición de `rappiPrice`/`draftRappiPrice`)
- **Superseded by**: —
- **Fuente de verdad vigente**: `MANIFEST.md`

## Contexto y problema

`Product.rappiPrice`, `ProductPriceDraft.draftRappiPrice` y `PriceHistory.oldRappi/newRappi` se capturaban manualmente en Productos y en el borrador de precios. El usuario aclaró que el precio Rappi **no se debe modificar nunca desde la app**: es un campo calculado = `precio normal + porcentaje de aplicación` (35% por defecto, configurable en Configuración).

## Decisiones de diseño

- **`Tenant.rappiMarginPercent Float @default(35)`** (migración `20270102120000_tenant_rappi_margin_percent`): configurable solo por `ADMIN` en Configuración («Porcentaje aplicación Rappi (%)», `0–100`). Al cambiarlo, se recalculan en la misma transacción los `Product.rappiPrice` de **todos** los productos del tenant; al ejecutar la migración se backfillean con `price * 1.35`.
- **Helper puro** `calculateRappiPrice(price, percent)` en `src/core/sales/pricing.js`: `roundMoney(Number(price) * (1 + Number(percent ?? 35) / 100))`.
- **El precio Rappi jamás se recibe del cliente**:
  - `productSchema` elimina `rappiPrice`; `createProduct`/`updateProduct` lo calculan desde el precio resultante y el porcentaje del tenant.
  - `priceDraftItemSchema` y `updateDraftSchema` eliminan `draftRappiPrice`; `createBatch`/`addBatchItems`/`publishBatch` calculan `draftRappiPrice` y `oldRappi`/`newRappi` con el porcentaje vigente.
  - En Productos la columna «Rappi (calc.)» es **solo lectura**; en el modal de borrador se muestra como vista previa calculada, sin campo editable.
- **Lectura en ventas**: `getContext()`/`layout.js` exponen `rappiMarginPercent`; `catalog/search` y `sale-service.loadEnrichedItems` calculan `rappiPrice` en caliente desde `product.price` + porcentaje del tenant, de modo que canales `RAPPI` siempre usan el valor correcto aunque haya datos antiguos.
- Las columnas existentes en BD (`Product.rappiPrice`, `ProductPriceDraft.draftRappiPrice`, `PriceHistory.oldRappi/newRappi`) se conservan para compatibilidad y auditoría, pero siempre escritas por el servidor.

## Criterios de aceptación

- Con 35% por defecto, un producto de `$10.000` tiene `rappiPrice = 13500`; al cambiar el porcentaje a `20`, pasa a `12000` y se actualizan todos los productos del tenant.
- `POST/PATCH /api/products` y `POST /api/price-drafts/[id]/items` con `rappiPrice`/`draftRappiPrice` en el payload **no** alteran el valor calculado.
- Publicar un lote actualiza `Product.price`, `Product.rappiPrice` y `PriceHistory` (`oldRappi`/`newRappi`) de forma atómica.
- Una venta con `channel: 'RAPPI'` usa el precio calculado; `WORKER` → `403` al cambiar el porcentaje.
- `npm run lint`, `npm test`, `npm run build`, `test:integration`, `test:smoke` en verde.

## Historial

- 2027-01-02: APPROVED / IMPLEMENTED. El usuario pidió eliminar toda edición manual del precio Rappi y calcularlo con el porcentaje configurable en Configuración.
