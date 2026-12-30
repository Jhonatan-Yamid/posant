# SPEC-0010 — Inventario organizado por categorías, origen ligado a proveedores, unidades, carga masiva y log de kardex

- **Estado**: IMPLEMENTED
- **Fecha**: 2026-12-29
- **Supersedes**: `MANIFEST.md` §2/§3/§4/§5 sobre categorías, origen libre de ingredientes, ajuste individual y kardex plano
- **Superseded by**: —
- **Fuente de verdad vigente**: `MANIFEST.md` (esta spec documenta intención, decisión e historial; si difieren, gana `MANIFEST.md`)

## Contexto y problema

1. En modo receta (`RECIPE_FIRST_ELSE_DIRECT`) los productos compuestos no descuentan `Product.stock`, pero Inventarios permitía editar esa cifra («stock fantasma») y mezclaba en una lista plana ingredientes, productos directos y compuestos.
2. Los ingredientes no tenían categoría y su campo `origin` era texto libre, sin relación con Proveedores (el detalle del proveedor ya mostraba `provider.ingredients` vía `Ingredient.providerId`, pero no era evidente cómo asociarlos).
3. Los productos de stock directo (p. ej. Cerveza Nacional) no podían clasificarse en una categoría de inventario como `Cervecería` sin alterar su categoría del menú POS ni los reportes.
4. El kardex mostraba `PRODUCT #id` y un solo delta, sin permitir ver qué se actualizó exactamente, quién y a qué hora.
5. Ajustar el inventario ítem por ítem con `+/−` y una petición por cambio era lento.

## Decisiones confirmadas con el usuario

- **Categorías**: una sola tabla `Category` con flag `isInventory` y un ítem propio en `Más` («Categorías de inventario», `ADMIN`); `Ingredient.categoryId` y `Product.inventoryCategoryId` apuntan a esas categorías. `Product.categoryId` (menú POS y reportes) **no cambia**.
- **Origen**: `origin` deja de ser campo abierto; el formulario de Ingredientes usa un desplegable buscable de Proveedores sobre `providerId`, y `origin` se serializa desde `Provider.name`. El detalle del proveedor muestra los insumos/productos asociados por ese FK. No se añade UI nueva para `ProviderProduct`.
- **Unidades**: catálogo declarativo `UNIT_OPTIONS` compartido por Productos e Ingredientes (`typeUnity`), mostrado pequeño sobre cada campo en Inventario.
- **Compuestos**: se **ocultan** de Inventarios y se **bloquea** el campo `Stock` en el formulario de Productos cuando tienen receta; `createProduct`/`updateProduct` y `adjustStockAtomic`/`bulkAdjustInventory` lo refuerzan (`400`).
- **Carga**: cantidades **absolutas** (enteros, decimales o `0`; se descarta cualquier palabra como «insuficiente» ni negativos) en un grid de 3 columnas por categoría, con título en rojo mientras haya pendientes y **una sola petición** `POST /api/inventory/bulk-adjust`.
- **Kardex**: clic en un registro abre el log completo de la operación (agrupada por `groupId` o `saleId`/`reference`), con autor, hora, cantidades en rojo (`−`) y verde (`+`), `antes → después` y unidad.

## Diseño técnico

### 1. Migración expand/contract y seed
- `Category.isInventory Boolean @default(false)`; `Ingredient.categoryId Int?`, `Product.inventoryCategoryId Int?` con FK a `Category` (`onDelete: Restrict`, `@@index([tenantId, categoryId])`); `InventoryMovement.groupId String? @db.VarChar(64)` con `@@index([tenantId, groupId])`.
- Backfill: categoría de inventario por defecto por tenant, asignación a ingredientes/productos existentes y `groupId` desde `reference` donde aplique. `Ingredient.origin` se conserva en BD solo para compatibilidad, sin escritura nueva.
- `prisma/seed.js`: categorías `Verduras`, `D1`, `Distribuidora`, `Cervecería`, asignación a ingredientes y productos directos, y sin escribir `origin` libre.

### 2. Backend
- `src/config/units.js`: `UNIT_OPTIONS`; `productSchema` e `ingredientSchema` validan `typeUnity` contra esa lista, `ingredientSchema` exige `categoryId` y `providerId` del tenant, `productSchema` añade `inventoryCategoryId` opcional.
- `src/application/catalog/catalog-service.js`: `createProduct`/`updateProduct` validan `inventoryCategoryId` y `Ingredient.categoryId`/`providerId` contra el mismo tenant; si la receta resultante no está vacía, fuerzan `stock: 0`/`minStock: 0` y rechazan `stock > 0`/`minStock > 0` (`400`).
- `src/infrastructure/http/crud-factory.js`: soporte declarativo `fixedWhere` y `defaultData` por entidad; `ENTITIES.inventoryCategories` usa `fixedWhere: { isInventory: true }` y `defaultData: { isInventory: true }` sobre `Category`, con permisos `categories:*`.
- `src/config/entities/index.js`: `searchSelect` en `providerId`, `categoryId` e `inventoryCategoryId`; `typeUnity` como `select` con `UNIT_OPTIONS`; `ingredients.serialize` deriva `origin: provider?.name`; columnas de ingredientes muestran categoría y proveedor. `MORE_ITEMS` añade `/inventory-categories`.
- `src/core/inventory/stock-input.js` y `src/core/inventory/stock-policy.js`: helper puro de parseo de cantidades (enteros/decimales/`0`, `.` o `,`, sin texto) y defensa en profundidad para rechazar ajustes a compuestos.
- `src/application/inventory/inventory-service.js`:
  - `getInventoryOverview`: resuelve `inventoryMode` por `CapabilityRegistry`; excluye compuestos en `RECIPE_FIRST_ELSE_DIRECT`; agrupa por categoría de inventario (`categories: [{ id, name, items }]` + `items` plano), con `lastUpdatedAt` del último movimiento.
  - `bulkAdjustInventory`: valida destinos y cantidades, calcula deltas y escribe todos los `InventoryMovement` con `groupId` compartido en un único `$transaction` (`TX_OPTIONS`).
  - `getMovementDetail`: agrupa por `groupId` (o `reference` / `saleId`), devuelve `stockBefore = stockAfter - delta`, nombre, unidad, `createdBy` y `createdAt`.
- Rutas delgadas: `POST /api/inventory/bulk-adjust`, `GET /api/inventory/movements/[id]/detail`, `entityRoutes('inventoryCategories')`.

### 3. UI
- `GenericFormModal.js`: `SearchableSelect` reutilizable para `type: 'searchSelect'`; oculta `stock`/`minStock` cuando la receta tiene ingredientes y envía `0`, con nota explicativa.
- `ProvidersScreen.js`: detalle reetiquetado «Productos / insumos asociados» con categoría, stock y unidad.
- `InventoryScreen.js`: categorías con grid de 3 columnas, unidad sobre el campo, nombre, última actualización, cantidad editable, título rojo para pendientes, contador y «Guardar cambios» (una petición); kardex clicable con modal de log rojo/verde, autor y hora.

## Criterios de aceptación

- `/api/inventory-categories` CRUD `ADMIN` solo sobre `Category.isInventory: true`, con `409` en duplicado y `403` para `WORKER`.
- `POST /api/ingredients` con `categoryId` y `providerId` válidos; `origin` devuelto como nombre del proveedor; el detalle del proveedor lista el ingrediente.
- `POST /api/products` con receta y `stock > 0` → `400`; con `inventoryCategoryId` válido y sin receta → `201`.
- `GET /api/inventory` de `hierba-mala` no incluye «Hamburguesa Doble» y agrupa ingredientes/productos directos por categoría de inventario; en `fruver-demo` (`DIRECT_ONLY`) siguen apareciendo todos los productos.
- `POST /api/inventory/bulk-adjust` con `"2"`, `"2.5"`, `"2,5"` y `"0"` guarda en una sola petición; con texto o negativo → `400` sin cambios parciales; ajustar un compuesto → `400`.
- `GET /api/inventory/movements/[id]/detail` devuelve todos los ítems del grupo con `stockBefore`, `delta`, nombre/unidad, `createdBy.username` y `createdAt`.
- En navegador: 3 columnas por categoría, unidad sobre el campo, título rojo de pendientes, guardado único y log de kardex clicable.
- `npm run lint`, `npm run build`, `npm test`, `npm run test:integration`, `npm run test:smoke` en verde.

## Historial

- 2026-12-29: APPROVED. Decisiones de categorías con `isInventory`, origen ligado a `providerId`, `UNIT_OPTIONS`, compuestos ocultos, carga masiva y log de kardex confirmadas por el usuario; se descarta el valor «insuficiente» (solo enteros, decimales y `0`).
- 2026-12-30: IMPLEMENTED. Migración expand/contract aplicada, seed actualizado, verificación completa (`lint`, `build`, `npm test` 27/27, `test:integration` 30/30, `test:smoke` 6/6) y revisión en navegador de `/inventory`, `/inventory-categories`, `/ingredients`, `/products` y `/providers`. Ajuste final: `/api/categories` filtra `isInventory: false` para que los desplegables del menú no mezclen categorías de inventario, y los compuestos ocultan «Categoría de inventario» junto con «Stock».
