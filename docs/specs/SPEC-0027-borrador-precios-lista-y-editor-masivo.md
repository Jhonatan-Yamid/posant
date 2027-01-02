# SPEC-0027 — Borrador de precios: lista vertical, modal y editor por categorías

- **Estado**: IMPLEMENTED
- **Fecha**: 2027-01-02
- **Supersedes**: UI de pills + detalle en línea de `PricingScreen.js`
- **Superseded by**: —
- **Fuente de verdad vigente**: `MANIFEST.md`

## Contexto y problema

La pantalla «Borrador de precios» mostraba los lotes como pills horizontales (`#17 enero - canceled`, `#15 subida precios - draft`), con el detalle del lote desplegado debajo y un formulario de agregado de un producto a la vez. El usuario pidió el flujo: barra superior de nuevo lote, lista vertical descendente tipo kardex, modal al seleccionar un lote y, para lotes `DRAFT`, un editor masivo de todos los productos agrupados por categoría del menú en columnas de a 3 con resaltado en rojo de cambios pendientes.

## Decisiones de diseño

1. **Barra superior**: se conserva el formulario «Nuevo lote de precios» (nombre + notas opcionales + botón *Crear lote*).
2. **Lista vertical descendente** (`card divide-y divide-line`, mismo estilo del kardex): `listBatches` ordena por `createdAt desc, id desc`; cada renglón muestra `#id`, nombre, estado (`DRAFT`/`PUBLISHED`/`CANCELLED`), fecha y número de productos; los renglones `DRAFT` incluyen botón de acción **Publicar** (publica los ítems seleccionados según `isSelected`, con confirmación). Desaparecen las pills.
3. **Modal al seleccionar un renglón**: reutiliza el layout de modal de `InventoryScreen` y muestra la información que antes se veía al seleccionar la pill: encabezado `#id · nombre · estado · notas · nº productos`, lista de ítems del lote con checkbox `isSelected`, `Actual → draft`, edición inline del precio, botón de revertir a precio actual y acciones **Cancelar** / **Publicar seleccionados** (solo `DRAFT`).
4. **Editor masivo dentro del modal (solo `DRAFT`)**: todos los productos activos del tenant, **agrupados por categoría del menú** (`category` en `/api/products`), con el título de la categoría encima y grilla `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3` igual a Existencias. Cada tarjeta muestra nombre, precio actual, vista previa del precio Rappi calculado y campo «Nuevo precio»; si el valor local difiere del precio actual se resalta en **rojo** (`border-danger`, `text-danger`) con contador de pendientes.
5. **«Agregar todo al lote»**: envía **solo los productos modificados** en una única petición `POST /api/price-drafts/[id]/items` (upsert atómico por `(batchId, productId)`), recarga el lote y limpia los cambios locales. Los cambios agregados persisten en `ProductPriceDraft` y se retoman al cerrar y reabrir la app las veces necesarias; los cambios locales sin agregar se pierden al cerrar.
6. **Carga completa del catálogo**: `/api/products` limita a `200` por página; `PricingScreen` pagina hasta `total` para incluir **todos** los productos.
7. **Sin cambio de BD ni nuevos endpoints**: la publicación atómica + `PriceHistory` y los permisos (`pricing:*` solo `ADMIN`) permanecen intactos. El precio Rappi nunca se edita (`SPEC-0026`).

## Criterios de aceptación

- Al entrar a Borrador de precios se ve la barra de nuevo lote y debajo la lista vertical descendente, sin pills.
- Cada lote `DRAFT` tiene botón **Publicar**; seleccionar cualquier renglón abre la modal con la info y los ítems del lote.
- En un lote `DRAFT` la modal muestra todos los productos por categoría del menú en grilla de 3 columnas; modificar un precio lo pone en rojo; «Agregar todo al lote» guarda los modificados en el borrador y al reabrir la app siguen ahí.
- Un lote `PUBLISHED`/`CANCELLED` no muestra el editor masivo ni permite agregar/precisionar precios.
- `npm run lint`, `npm test`, `npm run build`, `test:integration`, `test:smoke` en verde.

## Historial

- 2027-01-02: APPROVED / IMPLEMENTED. El usuario describió el flujo paso a paso y confirmó: publicar seleccionados, sin edición de precio Rappi y agrupación por categoría del menú.
