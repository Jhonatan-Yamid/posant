# SPEC-0002 — Categorías normalizadas y venta rápida sin modal

- **Estado**: IMPLEMENTED
- **Fecha**: 2026-12-27
- **Supersedes**: ninguna
- **Superseded by**: —
- **Fuente de verdad vigente**: `MANIFEST.md` (esta spec documenta intención, decisión e historial; si difieren, gana `MANIFEST.md`)

## Contexto y problema

1. `Product.category` es un campo de texto libre en el formulario de productos. Con el tiempo aparecen variaciones duplicadas (`"hamburguesa"`, `"hamburguesas"`, `"ambuerguesa"`), imposibles de corregir masivamente y que fragmentan reportes y filtros.
2. El POS muestra debajo del buscador tarjetas de **todo** el catálogo (300+ productos en operación real), haciendo la pantalla interminable y lenta.
3. Cada producto agregado abre un modal (`composer`) para confirmar cantidad/adiciones/observación. Agregar 10 hamburguesas exige 10 aperturas y cierres, y no permite añadir adiciones/observaciones con rapidez.
4. El sub-buscador de adiciones muestra los primeros 12 productos del catálogo sin filtrar por categoría de adición, mezclando platos principales con extras.

## Alcance

**In scope**
- Modelo `Category` (`tenantId`, `name`, `isAddition`, `isActive`) como única fuente de verdad; `Product.categoryId` FK en sustitución de `Product.category`.
- Migración con backfill automático de categorías existentes y creación de `Adiciones` (`isAddition=true`) por tenant si no existe.
- CRUD declarativo de `categories` (`ADMIN`) en `Más → Categorías`, con normalización de nombre, unicidad por tenant, flag `isAddition` y bloqueo de borrado con productos asociados.
- Formulario de productos: `categoryId` obligatorio en desplegable alimentado por `/api/categories` (sin input libre).
- POS sin modal de composer: combobox de búsqueda con agregado instantáneo, Enter/escáner directo, foco de vuelta; tarjetas inferiores solo de productos en comanda con «Todas» como primer chip y `+` de un toque; adiciones y observación en el acordeón; sub-buscador de adiciones filtrable solo por `Category.isAddition=true` con mini pills removibles.
- Actualización de `MANIFEST.md` antes del código, tests y verificación completa.

**Out of scope**
- Fusión automática de categorías con errores ortográficos (`"hamburguesa"` vs `"hamburguesas"`): el backfill crea una categoría por valor distinto; el `ADMIN` puede renombrar cualquiera desde el CRUD y, gracias a la FK, todos sus productos quedan corregidos a la vez.
- Múltiples precios por adición ni adiciones obligatorias por producto.
- Cola offline de ventas (sigue como mejora futura según `MANIFEST.md` §5).

## Decisión de arquitectura y alternativas descartadas

| Decisión | Justificación |
|---|---|
| **`Category` con `Product.categoryId` FK (sin `Product.category`)** | Una sola fuente de verdad: renombrar una categoría corrige cientos de productos en una escritura y hace imposible la duplicación por texto libre. La API sigue exponiendo `category` (nombre) mediante serialización declarativa para no romper reportes, inventario ni precios. |
| **Backfill en la migración SQL** | Los datos reales tienen 300+ productos; sin backfill la migración perdería su categoría. `SELECT DISTINCT tenantId, TRIM(category)` + `UPDATE ... JOIN` preserva el historial. |
| **`Category.isAddition` en lugar de comparar un nombre mágico** | Permite varias categorías de extras (`Adiciones`, `Extras`, `Acompañamientos`) y se administra desde el mismo CRUD; el backfill marca las que contengan «adici». |
| **Combobox con índice local + tarjetas de comanda** | Consultar el catálogo completo en cada pulsación añade latencia; el índice local (300–1000 productos en memoria) filtra en <1 ms. Las tarjetas solo de comanda eliminan el listado infinito y permiten repetir productos con 1 toque. |
| **Sin modal: adiciones/observación en el acordeón** | El modal añade 2–3 toques por producto; editar el detalle ya agregado en el acordeón conserva el flujo Search-First y deja el foco siempre en el buscador para encadenar productos. |

Alternativas descartadas:
- **Mantener `Product.category` como caché duplicada**: riesgo de desincronía al renombrar o borrar categorías.
- **Categoría única llamada exactamente «Adición»**: rígida y dependiente de ortografía.
- **Modal más rápido / confirmación con Enter**: sigue interrumpiendo el foco y obliga a cerrarlo en cada producto.

## Impacto en `MANIFEST.md`

Aplicado **antes** de escribir código, en las secciones:
- **§2**: `Category`, `Product.categoryId`, backfill y `tenant-guard` (`Category` en `TENANT_SCOPED_MODELS`).
- **§3**: entidad `categories`, `/api/categories`, `searchFields` con rutas anidadas y `config.serialize`, validación de `categoryId`.
- **§4**: permisos `categories:*` (`ADMIN`, denegado a `WORKER`), unicidad y bloqueo de borrado con productos.
- **§5**: flujo POS sin modal (combobox, tarjetas de comanda, adiciones por `isAddition`) y `Más → Categorías`.
- **§6**: checklist ampliado (ítem 11).

## Diseño de implementación

### Datos (`prisma/schema.prisma`, migración, seed)
- `model Category { id, tenantId, name String, isAddition Boolean @default(false), isActive Boolean @default(true), createdAt, updatedAt }`, `@@unique([tenantId, name])`, `@@index([tenantId])`, relación con `Tenant` y `Product[]`.
- `Product.categoryId Int` + relación `category Category @relation(fields: [categoryId], references: [id], onDelete: Restrict)` + `@@index([tenantId, categoryId])`; se elimina `Product.category`.
- Migración `category_table_and_pos_speed`: `CREATE TABLE Category`, `ALTER TABLE Product ADD COLUMN categoryId`, `INSERT ... SELECT DISTINCT` con `TRIM(category)` y `LOWER(category) LIKE '%adici%'` para `isAddition`, `UPDATE ... JOIN`, FK `RESTRICT`, `DROP COLUMN category`, y `Adiciones` por tenant si falta una categoría de adición. Los tenants creados después por `SUPERADMIN` reciben `Adiciones` (`isAddition=true`) en la misma transacción atómica de alta.
- `seed.js`: categorías `Hamburguesas`, `Cervezas`, `Bebidas`, `Entradas`, `Adiciones` (`isAddition=true`) y productos de ejemplo en `Adiciones`.

### Backend
- `categorySchema` en `src/config/schemas.js` (`name` trim 1–80, `isAddition`, `isActive`, `.strict()`); `productSchema` cambia `category` por `categoryId: z.number().int().positive()`.
- `src/application/catalog/category-service.js`: normaliza `name`, rechaza duplicados por tenant (`409`), impide borrar si existen productos (`409`), baja lógica por `isActive`.
- `/api/categories` y `/api/categories/[id]` vía `entityRoutes('categories', overrides)`; `permissions.js` añade `categories:*` para `ADMIN` y `Más → Categorías`.
- `tenant-guard.js`: `'Category'` en `TENANT_SCOPED_MODELS`.
- `crud-factory.js`: `buildWhere` resuelve rutas anidadas (`category.name`) y GET aplica `config.serialize` si existe.
- `catalog-service.js`: valida que `categoryId` pertenezca al tenant del ctx en alta/edición.
- `/api/catalog/search`: inclusive `category: { select: { name, isAddition } }`, devuelve `category` (string), `categoryId` e `isAddition`, busca por `category.name` y ordena por `category.name, name` (`take` ampliable hasta 1000).
- Adaptación de `inventory-service`, `report-service`, `price-draft-service` y `sale-service` para leer `category.name` manteniendo `category` como string en las respuestas.

### Frontend
- `src/config/entities/index.js`: config `categories` + `products` con campo `categoryId` tipo `select` requerido y `serialize` que proyecta `category.name` a `category`.
- `EntityManager`: `optionSets.categoryId === 'dynamic'` carga `/api/categories?limit=200`; `src/app/(app)/categories/page.js` y `MORE_ITEMS`/`AppShell` (icono `Tags`).
- `PosScreen.js`:
  - Eliminar `composer`, `startComposer`, `addToOrder` y el modal completo.
  - `addProductQuick(product)`: si existe línea con mismo `productId`, `additions` vacías y `observation` vacía -> incrementa `quantity`; si no, crea línea nueva; expande la categoría en el acordeón.
  - Buscador combobox con `q`, `activeIndex`, `dropdownOpen`, `matches` filtrados por índice local (`name`, `barcode`, `category`), `onKeyDown` y selección con agregado instantáneo + `setQ('')` + `searchRef.current?.focus()`.
  - Chips de categoría derivados de `items` (primero «Todas») y tarjetas de productos únicos de `items` con `+`.
  - Acordeón: `additionQueries[item.key]` + input con dropdown (solo `p.isAddition`, mientras haya texto), mini pills existentes con `✕`, observación existente; tras seleccionar adición se limpia el texto y vuelve el foco al mismo input.

## Criterios de aceptación

1. No existe `Product.category` en DB; todos los productos tienen `categoryId` válido del mismo tenant y la API sigue devolviendo `category` como nombre.
2. `ADMIN` crea/renombra categorías sin duplicados (`409`) y marca `isAddition`; `WORKER` recibe `403`; borrar categoría con productos -> `409`.
3. El formulario de productos no permite texto libre de categoría: solo selección de categorías existentes; `categoryId` ajeno o inexistente -> `400`.
4. `/api/catalog/search` devuelve `isAddition` y permite distinguir adiciones por `Category.isAddition`.
5. En el POS: seleccionar en el desplegable del buscador agrega el producto sin abrir modal, limpia el campo y devuelve el foco; Enter/escáner con coincidencia única agrega directo.
6. Las tarjetas bajo el buscador y los chips (primero «Todas») muestran solo productos presentes en la comanda; `+` incrementa en 1 toque.
7. El sub-buscador de adiciones solo muestra resultados mientras se escribe, restringidos a `Category.isAddition=true`, y las mini pills permiten quitarlas; adiciones y observación se editan en el acordeón.
8. Sin regresión en ventas, inventario (`BLOCK`/`CLAMP_ZERO`), precios, anulación, caja, reportes ni aislamiento entre tenants.

## Verificación

`npm run lint`, `npm run build`, `npm test`, y con servidor activo `npm run test:integration` + `npm run test:smoke` (ampliados con casos de `Category` y `/api/catalog/search`), más comprobación manual en `360px–430px`.

## Historial

| Fecha | Cambio | Estado |
|---|---|---|
| 2026-12-27 | Spec aprobada tras confirmar FK `categoryId`, flag `isAddition`, tarjetas de comanda y optimizaciones de velocidad | APPROVED |
| 2026-12-27 | Implementación: `Category` + migración con backfill, CRUD, POS sin modal, tests y verificación completa | IMPLEMENTED |
