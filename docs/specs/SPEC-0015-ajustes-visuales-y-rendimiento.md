# SPEC-0015 — Ajustes visuales, bloqueo acotado de caja y búsqueda de ingredientes

- **Estado**: IMPLEMENTED
- **Fecha**: 2026-12-30
- **Supersedes**: —
- **Superseded by**: —
- **Fuente de verdad vigente**: `MANIFEST.md`

## Contexto y problema

Tras `SPEC-0014` el usuario reportó siete ajustes de interfaz y rendimiento:
1. En Proveedores, el campo «Monto» del movimiento se desborda en celular.
2. En Productos, la receta de ingredientes usa un `<select>` nativo con demasiados ítems; se requiere desplegable con búsqueda **en servidor** sobre toda la tabla.
3. La franja superior saturada visualmente: doble línea `Hierba Mala` + `Hierba Mala · ADMIN · Stock: BLOCK`, logo y botones grandes; se requiere solo el nombre de la app y franja más ajustada con íconos más pequeños.
4. Sin caja abierta la app queda completamente tapada por la pantalla «Abrir caja»; solo debe bloquearse la creación de ventas (`/pos`), dejando menú y resto de la app disponibles.
5. «Verificar transferencias» tarda ~14,7 s por descargar 50 correos completos secuencialmente.
6. En Ventas del día, «Verificar transferencias» y el filtro de fecha están desalineados.
7. En modales, la «X» de cerrar queda desalineada respecto al área de hover.

## Decisiones confirmadas con el usuario

- Header: conservar **solo el nombre** (`Hierba Mala`), eliminar `ADMIN · Stock: BLOCK`, e íconos de alertas/salida **sin texto**, compactos (excepción controlada al mínimo táctil de 44 px en controles primarios).
- Ingredientes: **búsqueda en servidor** sobre toda la tabla del tenant (`guard('ingredients:read')`, sin tope de 200 cargados en cliente).
- Transferencias: reducir el escaneo a los **~24 correos más recientes** con **corte temprano al completar 5** transferencias válidas, priorizando el dominio del remitente configurado sin excluir Nequi/Super.

## Diseño técnico

- **Proveedores (`src/ui/providers/ProvidersScreen.js`)**: fila de tipo + monto en `flex-col sm:flex-row`, opciones cortas (`Factura`, `Pago`), `min-w-0 w-full` en ambos controles y `shrink-0` en «Agregar»; además `min-w-0` en la tarjeta móvil de `GenericDataTable.js` evita el desbordamiento del listado a 320 px.
- **Búsqueda de ingredientes**: nueva ruta delgada `GET /api/ingredients/search?q=` con `guard('ingredients:read')`, `where` con `tenantId` + `OR` (`contains` insensible a mayúsculas en `name`, `origin`, `provider.name`, `category.name`), `take: 30`, `orderBy: { name: 'asc' }`, respuesta `{ items: [{ value, label }] }`. Nuevo componente `src/ui/form-modal/IngredientSearchSelect.js` (input + popover filtrado en servidor con debounce, teclado `ArrowUp/Down/Enter/Escape`, clic fuera, etiqueta del seleccionado preservada) usado por `GenericFormModal.js` en lugar del `<select>` nativo de la receta; `EntityManager.js` deja de precargar 200 ingredientes.
- **Header (`AppShell.js`, `PushOptIn.js`)**: eliminar línea de rol/stock; `py-1.5`, logo `w-7 h-7`, nombre en una sola línea; PushOptIn y logout como botones `w-8 h-8` solo ícono (`title`/`aria-label` conservados).
- **Caja (`PosScreen.js`)**: estados «Verificando caja...» y «Abrir caja» renderizados dentro del contenido de `/pos` sin `fixed inset-0 z-50`; header y BottomNav siguen visibles y navegables. `sale-service.js` mantiene la validación `Debe abrir caja antes de crear ventas`.
- **Transferencias (`src/infrastructure/email/transfer-reader.js`)**: `MAX_CANDIDATES = 24`, descarga en lotes paralelos pequeños sobre la misma conexión `ImapFlow`, dos pasadas (dominio del remitente configurado primero, luego el resto) y corte temprano al recolectar 5 transferencias válidas; mismo contrato de `readRecentTransferEmails` y `GET /api/transfers/recent`.
- **Ventas del día (`SalesScreen.js`)**: encabezado `flex-col sm:flex-row sm:items-center sm:justify-between`, controles en una sola fila `items-center` con botón e input de fecha de la misma altura; leyenda «Día operativo 05:00–05:00» fuera de la fila de controles.
- **Cierre de modales**: estandarizar `button[aria-label="Cerrar"]` en `GenericFormModal`, `SaleCheckoutModal`, `InventoryScreen`, `ProvidersScreen`, `SalesScreen` y avisos de `PosScreen`/`AlertsScreen` con `flex items-center justify-center shrink-0 hover:bg-surface2` y headers `items-center`, centrando el hover sobre la «X».

## Criterios de aceptación

- A 320–360 px el formulario de movimientos de Proveedores no produce desbordamiento horizontal.
- En Productos, la receta busca ingredientes en servidor y permite seleccionar cualquier ingrediente del tenant, no solo los primeros 200.
- El header mide ~40–44 px, muestra únicamente el nombre de la app y dos íconos compactos sin texto.
- Sin caja abierta, `/pos` muestra «Abrir caja» pero el menú y el resto de la app siguen utilizables; crear ventas sigue fallando con 409 hasta abrir caja.
- «Verificar transferencias» responde en ~4–5 s (antes ~14,7 s) con hasta 5 transferencias reales.
- Botón y filtro de fecha de `/sales` comparten alineación; la «X» y su hover están centrados en todos los modales.
- `npm run lint`, `npm run build`, `npm test`, `npm run test:integration`, `npm run test:smoke` en verde.

## Historial

- 2026-12-30: APPROVED. Usuario solicita corrección de desbordamiento en Proveedores, buscador en servidor de ingredientes, franja superior limpia, bloqueo de caja acotado a ventas, aceleración de verificación de transferencias y alineación de controles/X de modales.
- 2026-12-31: IMPLEMENTED. Verificado en navegador (320/360 px y escritorio): header de 45 px con solo «Hierba Mala» e íconos de 32 px, sin caja abierta solo `/pos` muestra «Abrir caja» y el menú navega a `/sales`, buscador de ingredientes en servidor (200 sin precarga), 5 transferencias reales en ~4,5 s, «Verificar transferencias» y fecha alineados, «X» centrada (dx/dy = 0). `lint`, `build`, 31 unitarias, 30 integración y 6 smoke en verde.
