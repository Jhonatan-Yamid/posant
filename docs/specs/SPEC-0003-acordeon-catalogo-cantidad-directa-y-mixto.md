# SPEC-0003 — Acordeón de catálogo, cantidad directa, desplegables sin recorte y pedido Mixto

- **Estado**: IMPLEMENTED
- **Fecha**: 2026-12-27
- **Supersedes**: ninguna (refina la UX de `SPEC-0002` sin revertir `Category` ni el combobox sin modal)
- **Superseded by**: `SPEC-0004` (solo §5: acordeón de catálogo y resumen de comanda; conservan desplegables sin recorte y `OrderType.MIXED`)
- **Fuente de verdad vigente**: `MANIFEST.md` (esta spec documenta intención, decisión e historial; si difieren, gana `MANIFEST.md`)

## Contexto y problema

1. En `SPEC-0002` las tarjetas bajo el buscador muestran los productos ya agregados en comanda, pero con catálogos grandes o muchas líneas el bloque superior se vuelve un formulario larguísimo antes de llegar a la comanda y al cierre.
2. El desplegable del sub-buscador de adiciones se recorta en pantallas `360px–430px` por el `overflow-hidden` de la tarjeta del acordeón y el ancho reducido por el `ml-8` del detalle.
3. Los controles `−` / `+` obligan a pulsar 30 veces para capturar 30 unidades de un producto.
4. Falta un tipo de pedido «Mixto» para comandas con parte en mesa y parte para llevar.

## Alcance

**In scope**
- Eliminar el grid de tarjetas rápidas; chips de **todas las categorías del catálogo** (primero «Todas», excluyendo `isAddition=true`).
- «Todas» = acordeón de **todas las categorías colapsadas** por defecto; seleccionar otra categoría = **solo los productos de esa categoría desplegados**, con `−`, cantidad editable, `+`, subtotal y detalle (adiciones + observación).
- Cantidad editable entre `−` y `+`: al enfocar se selecciona el valor; escribir un número y pulsar Enter **fija la cantidad total** del producto/línea (`0` elimina); blurred/Escape sin cambio no destruye la línea.
- Resumen compacto de la comanda, **plegado por defecto**, cabecera con número de líneas y total, `Vaciar` y, al expandir, cada línea con adiciones/observación y cantidad editable.
- Desplegables de adiciones sin recorte: tarjeta sin `overflow-hidden`, `relative z-40` cuando hay un desplegable abierto, ancho alineado al de la tarjeta y `max-h` con scroll interno.
- `OrderType.MIXED` en `prisma/schema.prisma` + migración, `saleSchema` y botón «Mixto» en el selector de tipo de pedido (sin campos adicionales; detalle opcional en `generalObservation`).

**Out of scope**
- Desglose por línea de qué productos van en mesa y cuáles para llevar (decisión confirmada: solo botón `Mixto`).
- Cambios en inventario, caja, totales ni reportes más allá de aceptar `MIXED` como valor válido de `orderType`.
- Modales de agregación o cola offline (siguen prohibidos / diferidos según `MANIFEST.md`).

## Decisión de arquitectura y alternativas descartadas

| Decisión | Justificación |
|---|---|
| **Acordeón de catálogo colapsado + chip de categoría** | Mantiene el orden Search-First, evita listar 300+ productos de golpe y permite llegar a cualquier categoría en 1 toque sin pasar por un grid intermedio. |
| **Cantidad absoluta en vez de sumar al valor actual** | «Piden 30 hamburguesas» se resuelve escribiendo `30` + Enter (1 acción), sin depender de la cantidad previa ni de pulsar `+` repetidamente. |
| **Resumen de comanda plegado + detalle en el acordeón** | Evita duplicar el editor de adiciones en dos listas largas; la cabecera del resumen da el total siempre y se abre solo para revisar la composición. |
| **`MIXED` como valor del enum `OrderType`** | El tipo de pedido es dato de negocio persistido y consultado en reportes/tickets; añadirlo al enum y a Zod mantiene la validación centralizada sin lógica ad-hoc en handlers ni UI. |

Alternativas descartadas:
- **Tarjetas rápidas de comanda + acordeón simultáneos**: duplica listas y alarga el formulario (problema reportado).
- **Selector Mesa/Llevar por línea**: más toques y campos nuevos; el usuario eligió solo el botón `Mixto`.
- **Sumar la cantidad escrita a la actual**: obliga a restar mentalmente la cantidad previa cuando se quiere fijar un total.
- **Portal/dialog flotante para las adiciones**: añade complejidad de posicionamiento; basta corregir el contenedor `overflow-hidden` y el `z-index`.

## Impacto en `MANIFEST.md`

Aplicado **antes** de escribir código, en las secciones:
- **§2**: `OrderType.MIXED` en `Sale.orderType`.
- **§4**: regla de negocio del tipo de pedido `MIXED` (sin desglose por línea ni efectos en inventario/caja).
- **§5**: nuevo orden Search-First (`CategoryChips`, `CatalogAccordion`, `ComandaSummary`), cantidad editable, desplegables sin recorte y cuarto botón de tipo de pedido.
- **§6**: ítem 12 del checklist.

## Diseño de implementación

### Datos (`prisma/schema.prisma`, migración)
- `enum OrderType { DINE_IN TAKEAWAY DELIVERY MIXED }`; migración expand/contract de MySQL `ALTER TABLE Sale MODIFY orderType ENUM(...) NOT NULL DEFAULT 'DINE_IN'` generada por `prisma migrate dev` con la base detenida.

### Backend
- `src/core/sales/order-types.js`: constante `ORDER_TYPES = ['DINE_IN', 'TAKEAWAY', 'DELIVERY', 'MIXED']`, única fuente de los valores válidos (consumida por Zod y por la UI).
- `src/application/sales/sale-service.js`: `orderType: z.enum(ORDER_TYPES).default('DINE_IN')` (tanto en creación como en edición vía `.partial()`). Sin cambios en `validateCapabilities` (`MIXED` no exige dirección de domicilio).

### Frontend (`src/ui/pos/PosScreen.js`)
- Catálogo local `products` de `/api/catalog/search`; `catalogProducts = products.filter(p => !p.isAddition)`, `additions = products.filter(p => p.isAddition)`.
- `catalogCategories`: nombres únicos ordenados de `catalogProducts.map(p => p.category)`; chips = `['Todas', ...catalogCategories]`.
- Estado: `category` (`''` = Todas), `expandedCats` (map; al elegir «Todas» se vacía → todo colapsado; al elegir una categoría se fija `{ [cat]: true }`), `comandaOpen` (default `false`), `openProducts` (detalle por clave), `additionQueries`/`additionOpen`/`additionIndex`, `qtyDrafts` (texto temporal del input de cantidad).
- `qtyOf(productId)` = suma de `quantity` de todas las líneas con ese `productId`; `catalogSubtotal(productId)` = suma de `lineTotal` de esas líneas.
- `addProductQuick(product)`: incrementa en 1 la línea «limpia» (sin adiciones ni observación) o crea una con cantidad 1; abre el detalle de la categoría correspondiente.
- `decrementProduct(product)`: resta 1 de la línea limpia (o de la última línea del producto); elimina al llegar a 0.
- `setProductQuantity(product, raw)`: si `raw === '0'` elimina todas las líneas del producto; si no, conserva las líneas con adiciones/observación y ajusta/crea la línea limpia para que el total del producto sea exactamente `raw` (redondeo a 3 decimales como `changeQty`).
- `setLineQuantity(key, raw)`: fija la cantidad de una línea individual en el resumen (`0` elimina); mismo manejo de borrador/texto.
- `QuantityInput` interno reutilizable: `type="number"`, `min="0"`, `step="1"`, `onFocus={e => e.target.select()}`, `Enter` confirma y devuelve el foco, `Escape` restaura, `blur` confirma (vacío → restaura valor previo). Controles `−` y `+` de `44x44px` (`.touch`).
- Detalle del producto (adiciones + observación): accesible desde el acordeón (línea limpia; si no existe, `addProductQuick` la crea al abrir) y desde cada línea del resumen. Sub-buscador filtrado por `p.isAddition`, solo mientras hay texto, con mini pills `✕` y foco de vuelta.
- Corrección de recorte: tarjetas del acordeón con `relative` y `z-40` cuando algún `additionOpen` de esa categoría está activo, **sin `overflow-hidden`**; cabecera con `rounded-t-[1.5rem]`, último bloque con `rounded-b-[1.5rem]`; wrapper del sub-buscador con `-mx-3` / `ml-0` para ocupar el ancho completo; lista con `max-h-[40dvh] overflow-y-auto` y `z-40`.
- `ORDER_TYPES` añade `{ value: 'MIXED', label: 'Mixto' }`; selector en `grid-cols-2` para que «Para llevar» no se corte en `360px`.

## Criterios de aceptación

1. No existe el grid de tarjetas bajo el buscador; los chips salen del catálogo, «Todas» primero, sin categorías `isAddition`.
2. Con «Todas», todas las categorías aparecen colapsadas; al elegir una categoría solo se muestran sus productos desplegados con `−`, cantidad editable, `+`, subtotal, adiciones y observación.
3. Escribir `30` + Enter en la cantidad fija 30 unidades del producto en 1 acción; `0` elimina; `−`/`+` siguen ajustando de 1 en 1; el resumen de comanda refleja la misma cantidad y total.
4. El desplegable de adiciones no se recorta ni a la derecha ni abajo en `360px–430px`, con scroll interno si hay muchas coincidencias.
5. El botón «Mixto» guarda `orderType: 'MIXED'` y es aceptado por `POST/PATCH /api/sales` y persistido en MariaDB.
6. Sin regresión en combobox, foco de vuelta, `Category`/`isAddition`, inventario (`BLOCK`/`CLAMP_ZERO`), precios, anulación, caja, reportes ni aislamiento entre tenants.

## Verificación

`npm run lint`, `npm run build`, `npm test`, y con servidor activo `npm run test:integration` + `npm run test:smoke`, más comprobación en navegador a `360px–430px` del flujo «30 hamburguesas + adición + observación + Mixto» y del desplegable de adiciones sin recorte.

## Historial

| Fecha | Cambio | Estado |
|---|---|---|
| 2026-12-27 | Spec aprobada tras confirmar «solo botón Mixto», acordeón de catálogo + resumen compacto y cantidad absoluta con Enter | APPROVED |
| 2026-12-27 | Implementación, migración `order_type_mixed`, tests y verificación en navegador a ancho móvil | IMPLEMENTED |
