# SPEC-0004 — Comanda por unidad, chips de categoría y acordeón solo de ítems agregados

- **Estado**: IMPLEMENTED
- **Fecha**: 2026-12-27
- **Supersedes**: `SPEC-0003` §5 (acordeón de catálogo y resumen compacto de comanda); conserva sus correcciones de desplegables sin recorte y `OrderType.MIXED`
- **Superseded by**: —
- **Fuente de verdad vigente**: `MANIFEST.md` (esta spec documenta intención, decisión e historial; si difieren, gana `MANIFEST.md`)

## Contexto y problema

Tras probar `SPEC-0003`, el usuario reportó tres problemas de UX:

1. El acordeón agrupaba las líneas por producto y ofrecía un único editor de adiciones/observación para la línea «limpia», por lo que **no se podía personalizar cada unidad por separado** (ej. 15 hamburguesas clásicas con adiciones y observaciones distintas).
2. Al elegir un chip de categoría se volvían a mostrar **todos los productos del catálogo** de esa categoría, incluidos los que no están en la comanda.
3. El bloque separado de «Comanda» **duplicaba** la funcionalidad ya presente en el acordeón y añadía ruido visual.

## Alcance

**In scope**
- **Chips de categoría** (primero «Todas», excluyendo `isAddition=true`) reemplazan al acordeón de categorías: **solo se muestran las categorías que tienen productos agregados** a la comanda; las categorías vacías se ocultan (y si no hay unidades agregadas no se renderiza ningún chip). Solo filtran qué categorías con ítems agregados se muestran.
- **Acordeón de comanda = única lista editable**: solo categorías con ítems agregados y solo los productos agregados; se elimina el bloque separado de «Comanda».
- **Una fila hija por unidad** bajo un **ítem global de producto**: el ítem global y las 15 (o N) filas hijas quedan **colapsados por defecto** para evitar ruido; los hijos solo se ven al abrir el ítem global, y el detalle (adiciones/observación) de cada hijo solo se ve al abrir ese hijo.
- Cada unidad guarda **`SaleProduct` propio** con `quantity: 1` y sus propias adiciones y observación, modificables por separado.
- **Cantidad a agregar** en el buscador principal (defecto 1, seleccionable al enfocar): escribir `N` + Enter o seleccionar un producto crea `N` unidades independientes en un solo gesto.
- **Control `− [N] +` junto al ítem global del producto**: `+` agrega una unidad, `−` quita la última unidad y el **número editable en el centro** fija el total de unidades de ese producto al pulsar `Enter` (conserva las unidades ya personalizadas y crea/elimina unidades independientes hasta alcanzar `N`; `0` elimina todas).
- **Barra compacta de totales** bajo el acordeón (`N unidades · Total $X` + `Vaciar`) y subtotal por categoría; sin resumen duplicado.
- Conservar: combobox Search-First sin modal, foco de vuelta, sub-buscador de adiciones filtrado por `Category.isAddition=true`, desplegables sin recorte en `360px–430px` (`z-40`, sin `overflow-hidden` en tarjetas, `max-h` con scroll interno), `OrderType.MIXED`, precios/inventario/caja/anulación intactos.

**Out of scope**
- Edición masiva de adiciones/observación sobre varias unidades a la vez (se resuelve con `+` duplicando una unidad ya configurada).
- Cambios en `prisma/schema.prisma`, migraciones ni contratos de API (el backend ya acepta múltiples `SaleProduct` con el mismo `productId`).
- Modales de agregación o cola offline.

## Decisión de arquitectura y alternativas descartadas

| Decisión | Justificación |
|---|---|
| **1 `SaleProduct` por unidad (`quantity: 1`)** | Es la única forma de que cada hamburguesa lleve adiciones/observación independientes sin añadir campos al esquema ni lógica de desglose en el backend. El consumo de receta/stock y los totales son idénticos a una línea con `quantity: N`. |
| **Ítem global colapsado > hijos colapsados > detalle** | Mantiene la vista limpia: 15 hamburguesas = 1 renglón hasta que se abre el producto, y el detalle de cada unidad solo aparece al abrir esa unidad. |
| **Chips en lugar de acordeón de categorías** | Elegir categoría es 1 toque; el acordeón queda reservado exclusivamente para la comanda (lo ya agregado). |
| **Cantidad a agregar en el buscador** | «Piden 15 hamburguesas» se captura en un gesto y genera 15 unidades listas para personalizar, sin 15 pulsaciones de `+` ni 15 búsquedas. |

Alternativas descartadas:
- **Lote compacto con `quantity: N` + «Separar 1»** (opción inicial del usuario, luego descartada): obliga a separar manualmente cada unidad que se quiere personalizar.
- **Acordeón de catálogo completo**: mostraba productos no agregados y hacía interminable la pantalla.
- **Bloque «Comanda» separado**: duplicaba edición y totales (queja explícita del usuario).

## Impacto en `MANIFEST.md`

Aplicado **antes** de escribir código en:
- **§5**: nuevo orden Search-First (`SearchBar` con cantidad a agregar → `CategoryChips` → `ComandaAccordion` solo de ítems agregados → `TotalsBar` → `CheckoutBar`), jerarquía ítem global / unidad hija, y eliminación del resumen duplicado.
- **§6**: ítem 12 anota la sustitución parcial de `SPEC-0003` y se añade el ítem 13.

## Diseño de implementación (`src/ui/pos/PosScreen.js`)

- **Estado de comanda**: `items` = array de unidades, cada una `{ key, signature, productId, product, category, quantity: 1, unitPrice, additions: [], observation: '' }`. No se agrega cantidad a una línea existente: cada unidad es una línea nueva (o se elimina con `−`).
- **Agregado**: `addUnits(product, n)` crea `n` líneas `newLine(product, 1)` en un solo `setItems`; `addQty` (defecto `1`) se edita dentro de la píldora del buscador (`× [N]`), con `onFocus=select` y `Enter` que fija el número a agregar (o confirma la coincidencia única del combobox). `+` en el ítem global y en el encabezado de categoría agrega 1 unidad.
- **Agrupación derivada** (`useMemo`): `groupedCategories` = `Map<category, Map<productId, { product, lines }>>` construido **solo** desde `items`; `chipCategories` = `groupedCategories.map(g => g.category)` (sin categorías vacías ni `isAddition=true`). `visibleGroups` usa `effectiveActiveCategory` (si la categoría activa se vacía, vuelve a «Todas»). Nunca se renderizan productos sin líneas ni chips de categorías sin productos agregados.
- **Control por producto**: `setProductQuantity(productId, raw)` fija el total de unidades del producto (conserva las primeras `N` unidades, incluidas las personalizadas; añade unidades nuevas con `newUnit(product)` o elimina las últimas; `0` elimina todas) y `decrementProduct(productId)` quita la última unidad. `productQtyDrafts` mantiene el texto mientras se edita (`onFocus=select`, `Enter`/`blur` confirma, `Escape` revierte) y se limpia al cambiar la comanda por otro camino.
- **Colapso**: `expandedCategories` (al tocar un chip se activa esa categoría y se expande; al agregar un producto se expande su categoría para mostrar el feedback; «Todas» deja todas colapsadas), `expandedProducts` (todo colapsado por defecto; **solo** se abre al tocar el encabezado del ítem global, ni al agregar unidades ni al pulsar `+`), `expandedUnits` (todas las unidades colapsadas por defecto; el detalle de adiciones/observación solo aparece al abrir esa unidad).
- **Encabezado de categoría**: nombre, `×N` unidades y subtotal; **ítem global**: nombre, `×N`, subtotal y `+` de una unidad; **fila hija**: `−` (elimina esa unidad), chevron (abre su detalle), resumen de adiciones/observación o precio, y subtotal de la unidad.
- **Detalle por unidad**: `renderDetail(item)` con `additionQueries[item.key]`, `additionOpen[item.key]`, `additionIndex[item.key]` y `openProducts[item.key]`; dropdown con `relative z-40`, sin `overflow-hidden` en la tarjeta, ancho completo y `max-h-[40dvh] overflow-y-auto`.
- **Carga de venta existente (`?sale=`)**: cada `SaleProduct` se convierte en una unidad (`quantity: 1`); si un `SaleProduct` histórico tuviera `quantity > 1`, se expande en `quantity` unidades con las mismas adiciones/observación para mantener la edición por unidad.
- **Totales**: `subtotal` y `total` calculados desde `items`; barra compacta `N unidades · Total $X` + `Vaciar` reemplaza al antiguo `ComandaSummary`.

## Criterios de aceptación

1. El buscador agrega `N` unidades independientes de un producto en un gesto (defecto 1) y devuelve el foco; sin modales.
2. Los chips muestran **únicamente** las categorías con productos agregados («Todas» primero, sin `Adiciones` ni categorías vacías) y filtran la comanda; sin ítems agregados no hay chips.
3. El acordeón muestra **únicamente** categorías y productos con unidades agregadas; no aparece ningún producto del catálogo sin agregar. Junto al ítem global están `− [N] +`: `+`/`−` ajustan de 1 en 1 y escribir `15` + `Enter` en el número central fija 15 unidades independientes (conservando las personalizadas).
4. Bajo «Hamburguesa Clásica» aparecen `×15` unidades hijas, todas colapsadas; al abrir el ítem global se ven las 15 filas y cada una puede abrir su propio editor de adiciones y observación, modificarlas o eliminarse individualmente sin afectar a las demás.
5. No existe el bloque separado de «Comanda»; hay subtotal por categoría y una barra compacta con total y `Vaciar` antes del cierre.
6. El desplegable de adiciones no se recorta en `360px–430px`; `Mixto`, combobox, inventario (`BLOCK`/`CLAMP_ZERO`), precios, caja, anulación y aislamiento entre tenants sin regresión.

## Verificación

`npm run lint`, `npm run build`, `npm test`, y con servidor activo `npm run test:integration` + `npm run test:smoke`, más comprobación en navegador del flujo «15 hamburguesas clásicas → 3 variantes distintas con adiciones/observación → Total → Mixto» y del desplegable a ancho móvil.

## Historial

| Fecha | Cambio | Estado |
|---|---|---|
| 2026-12-27 | Spec aprobada tras confirmar chips en lugar de acordeón de categorías, acordeón solo de ítems agregados, una fila hija por unidad bajo su ítem global (todo colapsado) y barra compacta de totales | APPROVED |
| 2026-12-28 | Implementada y verificada: `PosScreen.js` por unidad (`addUnits`, 1 `SaleProduct` por unidad), colapso por defecto de ítem global y unidades, chips filtrando solo lo agregado, barra compacta de totales sin bloque duplicado; `lint`, `build`, `npm test` (13/13), `test:integration` (18/18), `test:smoke` (6/6) y navegador a 360–430px sin recorte ni errores de consola | IMPLEMENTED |
| 2026-12-28 | Refinamiento UX solicitado: ocultar chips de categorías sin productos agregados, restaurar `−` junto a `+` en el ítem global y recuperar el número editable central `− [N] +` que fija el total de unidades con `Enter` | IMPLEMENTED |
