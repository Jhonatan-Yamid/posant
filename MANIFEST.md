# POSANT — MANIFEST (Única fuente de verdad)

> Raíz del proyecto: `posant/`. Este documento se **relee antes de cada tarea nueva**. Si una decisión de arquitectura cambia, se propone y aprueba su actualización **antes** de tocar código. Si algo no está definido aquí, se pregunta en lugar de inventar una estructura distinta.
> Referencias: `C:\Users\USUARIO\Desktop\db.txt` (esquema de referencia; **la fuente ejecutable es `prisma/schema.prisma`**, que ya incorpora los ajustes listados en §2) y `../carta/` (PNG/PSB de carta: Hamburguesas, Asados, Entradas, Bebidas Calientes/Frías, Cervezas 1/2, Licores, Cocktails Autor, De la casa, portada/contraportada; fuente para categorías y seed, no modificar sin pedirlo).

## 1. Stack y Reglas Técnicas

- **Next.js 16.5.3 (App Router) + React 19**, **JavaScript (NO TypeScript)** en toda la aplicación (`.js`/`.jsx`/`.mjs`); `jsconfig.json` con alias `@/*` -> `src/*`. Antes de escribir código, cumplir `AGENTS.md` (leer guías en `node_modules/next/dist/docs/`).
- **Prisma ORM 5** + **MariaDB/MySQL** (`provider = "mysql"`, `DATABASE_URL`, `SHADOW_DATABASE_URL`), migraciones en `prisma/migrations/` y seed en `prisma/seed.js`.
- **Tailwind CSS v4** (`@import "tailwindcss"` + `@theme inline` en `src/app/globals.css`), **Zod v4**, **React Hook Form** + `@hookform/resolvers`, **NextAuth v4 (Credentials)** + `bcryptjs`, **PWA** (`src/app/manifest.js`, `public/sw.js`, `public/icons/`).
- **Clean Architecture / modular**, con regla de dependencia estricta: `app/ui -> application -> core`; `infrastructure` implementa los ports; **cero lógica de negocio en route handlers ni componentes**:
  - `src/app/` — App Router: `(auth)/login`, `(app)/pos|sales|inventory|products|ingredients|providers|reports|settings`, `api/` (handlers delgados).
  - `src/core/` — dominio sin framework: `tenancy`, `auth`, `catalog`, `sales`, `inventory`, `pricing`, `cash`, `ports`, `errors.js`.
  - `src/application/` — casos de uso por módulo: `sales` (Create/Update/Close/Void), `inventory` (AdjustStock/GetInventory), `pricing` (CreateDraftBatch/PublishDraftBatch), `providers` (RegisterMovement/GetBalance), `cash` (OpenSession/CloseSession), `catalog`, `reports`.
  - `src/infrastructure/` — adapters: `db/prisma` (client, base-repository, tenant-guard, tx), `printers/thermal` (HTTP `Branch.printerApi`), `whatsapp` (enlace `wa.me` con ticket formateado), `http/crud-factory`, `pwa`.
  - `src/modules/` — composición por capacidad: `registry`, `strategies/inventory`, `pipelines/sale-pipeline`, perfiles declarativos (`RESTAURANT`/`FRUVER`/`HYBRID`).
  - `src/ui/` — `data-table`, `form-modal`, `pos` (SearchBar/ProductComposer/OrderTree/CheckoutBar), `layout` (AppShell/BottomNav/ThemeApplier), pantallas por módulo.
  - `src/config/` — `permissions.js`, `schemas.js`, `entities/` (configs CRUD declarativos); `src/lib/` — utils puros (money, dates, zod helpers).
- **Verificación obligatoria**: `npm run lint`, `npm run build`, `npm test`, y con servidor activo `npm run test:integration` + `npm run test:smoke`. Base local: MariaDB 13.1 en `127.0.0.1:3306`, bases `posant` / `posant_shadow` (ver `.env.example`).

## 2. Arquitectura Multitenant y Patrones

- **Una sola base de datos**, aislamiento **lógico obligatorio** por `tenantId` (y `branchId` donde aplique) en **toda** consulta, escritura y transacción. Nunca existe query sin scope.
- **Jerarquía**: `Tenant` -> `Branch` -> `User` (`ADMIN` | `WORKER`). Unicidad de usuario **por tenant**: `@@unique([tenantId, email])` y `@@unique([tenantId, username])` (SaaS real: misma identidad en otro tenant es válida). **Fuente única de configuración**: marca/fiscal/branding/NIT/tema/política/capacidades en `Tenant`; dirección/teléfono/impresora operativos en `Branch`.
- **Ajustes ya aplicados sobre `db.txt` en `prisma/schema.prisma`**: `Tenant.address/phone`, `themeMode=LIGHT`, `primaryColor=#FEDB71`; unicidad de `User` por tenant; `PriceDraftBatch.publishedById`; `CashRegisterSession.closedById`; `InventoryMovement.saleId` + `createdById`; `Sale.voidedBy` + `@@index([tenantId,branchId,status])`; `Product` `@@index([tenantId,name])`; `Utils` eliminado (ambiguo). `Product.barcode` se valida único por tenant en aplicación + `@@index([tenantId, barcode])` (MySQL/Prisma sin índice parcial real); `ProductIngredient` valida en app/transacción que `product` e `ingredient` pertenezcan al mismo `tenantId`. Migraciones futuras: expand/contract, backfill, luego constraints.
- **`TenantContext`** (`src/core/tenancy/context.js`): resuelto desde sesión NextAuth y validado contra DB; contiene `{ tenantId, branchId, userId, role, tenantSlug, tenantName, themeMode, primaryColor, stockZeroPolicy, capabilities }`. Guards: `getContext`, `requireAuth`, `requirePermission`, `guard(permission)`.
- **Defensa en profundidad**: `BaseRepository` inyecta `tenantId`/`branchId` en `where`/`create`/`update`/`delete`, más extensión Prisma `$extends` con `AsyncLocalStorage` (`tenant-guard.js`) que inyecta y valida scope en **todos** los modelos de negocio (incluye `Game`, `Alert`, `Subscription`); conflicto de scope o escritura sin `tenantId` -> **403**. Modelos con `branchId` obligatorio: `Sale`, `CashRegisterSession`, `InventoryMovement`.
- **Patrón Registry + Strategy + Pipeline** — **prohibido** `if (negocio === 'A') else if (negocio === 'B')` o cualquier bifurcación por tipo de negocio en rutas, servicios o UI CRUD:
  - `CapabilityRegistry.resolve(tenant)` (`src/modules/registry/capability-registry.js`) es el **único** punto de resolución: perfiles declarativos `RESTAURANT` / `FRUVER` / `HYBRID` + overrides de `Tenant.capabilities`, filtrados a claves de `DEFAULT_CAPABILITIES`: `usesTables`, `usesModifiers`, `usesKitchenNotes`, `usesDeliveryAddress`, `usesGames`, `usesCashSession`, `usesThermalPrint`, `inventoryMode`. La UI renderiza secciones desde un mapa de capacidades, no por `type ===`.
  - `InventoryStrategy` (`src/modules/strategies/inventory/index.js`): `RECIPE_FIRST_ELSE_DIRECT` (restaurante/híbrido) y `DIRECT_ONLY` (fruver), elegidas **exclusivamente** por `capabilities.inventoryMode`.
  - `SalePipeline` (`src/modules/pipelines/sale-pipeline.js`): hooks por etapa `validate -> persist -> inventory (beforeCommit) -> afterCommit (impresión/notify)` y `onVoid`; crear/editar/cerrar/anular usan el mismo pipeline con comando distinto; los hooks se habilitan por capacidades.
- **Decisiones confirmadas** (resueltas, no reabrir sin actualizar este manifest): Auth = **NextAuth Credentials**; unicidad = **por tenant**; config tienda = **Tenant (brand/fiscal) + Branch (operación)**; política stock en 0 = **`BLOCK` por defecto**; anulación = **composición actual + auditoría** (snapshot de receta = mejora futura); PWA = **shell + catálogo**, cola offline de ventas = mejora futura.
- **Datos de referencia del seed**: tenants `hierba-mala` (`RESTAURANT`, receta primero + juegos) y `fruver-demo` (`FRUVER`, stock directo); `admin@posant.demo`/`worker@posant.demo` con credenciales distintas por tenant para probar aislamiento.

## 3. Estandarización de Código y CRUDs

- **Frontend dirigido por schema**: `GenericDataTable` (tabla en desktop, lista de tarjetas compactas en móvil: título/subtítulo/meta/acción/chevron) y `GenericFormModal` (React Hook Form + resolver Zod), alimentados por `entityConfig` declarativo en `src/config/entities/index.js`: `resource`, `model`, `title`, `singular`, `apiPath`, `permissions`, `searchFields`, `include`, `schema`, `columns`, `fields`. La misma config alimenta `EntityManager` / `EntityPage` y el backend; sin switches por entidad.
- **Backend**: `BaseRepository` + `createCrudHandlers` / `entityRoutes` (`src/infrastructure/http/crud-factory.js`). Route handlers delgados: `parse -> auth/tenant guard -> controller/use-case -> response`. Rutas uniformes: `GET /api/:entity` (`?q=&page=&limit=&filtros=` -> `{ items, total, page, limit }`, default 25 / máx 200), `POST` -> `201 { item }`, `GET /api/:entity/[id]` -> `{ item }`, `PATCH` -> `{ item }`, `DELETE` -> `{ ok: true }`.
- **Endpoints de dominio** (nunca CRUD ciego): `/api/sales/*` (crear/actualizar/pagar/imprimir/anular/totales), `/api/price-drafts/*/publish|cancel|items`, `/api/cash-sessions/open|close`, `/api/inventory/adjust|movements`, `/api/catalog/search`, `/api/reports`, `/api/context`, `/api/settings`.
- **Errores normalizados** (`src/core/errors.js`, `withErrorHandling` / `errorResponse`): `{ error: { code, message, details } }`. `400 BAD_REQUEST` / `VALIDATION_ERROR` (Zod), `401 UNAUTHORIZED`, `403 FORBIDDEN` (permiso o tenant), `404 NOT_FOUND` (no existe en el tenant), `409 CONFLICT` (stock, doble void, caja abierta/cerrada), `500 INTERNAL_ERROR`. Nunca exponer stack ni mensajes crudos de Prisma.
- **Validación**: todo payload por Zod (`parse` en POST, `.partial()` en PATCH). `tenantId`/`branchId` **jamás** del cliente: se derivan de la sesión.

## 4. Reglas de Negocio Innegociables

- **Inventario (venta atómica)**: en `prisma.$transaction`: (1) cargar productos+recetas+stock con scope; (2) resolver `InventoryStrategy` por registry; (3) agregar requerimientos por ingrediente o producto; (4) aplicar `Tenant.stockZeroPolicy`: `BLOCK` (default: `409 CONFLICT` con `{ resource, required, available, unit, policy }` y **rollback total**) o `CLAMP_ZERO` (tope en 0 + warning/movimiento explícito); (5) persistir `Sale`, `SaleProduct`, `SaleProductAddition`, `SalePayment` con snapshot `unitPrice`; (6) actualizar stock con condición `stock >= requerido` y crear `InventoryMovement` (`SALE_DEDUCTION`, `reference: SALE:<id>`). Regla base: si el producto tiene `ProductIngredient` descuenta **ingredientes**; si no, descuenta **`Product.stock`**. `InventoryMovement` registra `tenantId`, `branchId`, `type` (`SALE_DEDUCTION`/`SALE_REVERSAL`/`PURCHASE_IN`/`ADJUSTMENT`/`WASTE`/`RETURN`), `targetType` (`INGREDIENT`|`PRODUCT`), `delta`, `stockAfter`, `saleId`, `createdById`, `reference`. Efectos externos (térmica/WhatsApp) **después del commit** e idempotentes.
- **Precios**: cambios en borrador (`PriceDraftBatch` `DRAFT`/`PUBLISHED`/`CANCELLED` + `ProductPriceDraft` con `currentPrice`, `draftPrice`, `draftRappiPrice`, `isSelected`). Publicación **atómica** en `$transaction`: leer items seleccionados scoped -> actualizar `Product.price`/`rappiPrice` -> insertar `PriceHistory` (`oldPrice`/`newPrice`, `batchId`, `changedById`, `changedAt`) -> marcar batch `PUBLISHED` (`publishedAt`, `publishedById`). **Ventas y reportes históricos leen únicamente `SaleProduct.unitPrice`** y totales guardados en `Sale`; jamás recalculan con `Product.price` vigente.
- **Anulación de ventas**: **solo `ADMIN`**, **idempotente** (`VOIDED` o `stockReversed=true` -> `409`). En `$transaction`: leer venta scoped; reponer por composición actual con la `InventoryStrategy` del tenant (`SALE_REVERSAL`, `VOID_SALE:<id>`); marcar `VOIDED`, `stockReversed=true`, `voidedAt`, `voidedById`, `voidReason`; recalcular impacto en sesión de caja si aplica (ajuste trazable, sin borrar historial). **No existe borrado físico de ventas.**
- **Roles** (`src/config/permissions.js`, matriz `${resource}:${action}`, `can(role, permission)`): `ADMIN` acceso total. `WORKER` **solo** `inventarios` (leer, ajustar limitado, movimientos) y `ventas` (crear, actualizar, pagar, imprimir, compartir, ver sin totales); **denegado**: borrar/anular ventas (`sales:delete`/`sales:void`), descuentos (`sales:discount`), totales del día (`sales:totals`), cerrar caja (`cash:close`), productos/ingredientes/proveedores/precios/reportes/configuración. Aplicado en API **y** navegación; fuera de matriz -> `403`.
- **Cierre de caja**: `CashRegisterSession` **OPEN por sucursal** (una sola con `closedAt: null`; apertura duplicada -> `409`). Separación exacta de **`CASH`, `TRANSFER`, `CARD`** (`MIXED` desglosado en `SalePayment` por método; nunca mezclar métodos en un total). Esperado = `openingCash + Σ pagos de ventas PAID por método` (`expectedCash`, `expectedTrans`, `expectedCard`); cierre registra `declaredCash`, `declaredCard`, `declaredTrans`, `differenceCash`, `notes`, `closedAt`, `closedById`. Ventas `VOIDED` no suman. **Cambio/devuelta**: `changeAmount = cashReceived - totalAmount` (o sobre parte `CASH` en `MIXED`), siempre `>= 0`; pago insuficiente -> `400/409` sin persistir.
- **Consistencia numérica**: dinero a 2 decimales (`roundMoney` en `src/core/sales/pricing.js`), stock a 4 decimales (`round` en `stock-policy` / strategies).
- **Criterios de aceptación observables**: `WORKER POST /api/products` -> `403`; hamburguesa con receta x2 con pan insuficiente -> `409` + rollback total; cerveza sin receta x2 -> descuenta `Product.stock`; `$50.000` sobre `$38.500` -> `changeAmount = 11500` y reflejo en `CASH`/cierre; publicar draft -> `Product` + `PriceHistory` + `PUBLISHED` atómicos con histórico intacto; void `ADMIN` -> repone stock + `SALE_REVERSAL` + idempotente + impacto de caja trazable; aislamiento entre tenants confirmado.

## 5. UX/UI Mobile-First y Tema

- **Viewport prioritario `360px–430px`**: AppShell = header compacto + contenido + `BottomNav` fija móvil (Ventas, Caja/Mesas, Inventario, Más); desktop = sidebar/topbar reutilizando los mismos componentes. Controles táctiles **mínimos `44x44px`** (`.touch`), sin scroll horizontal, bordes `2xl/3xl`, sombras suaves, contraste AA, foco visible con `--accent`.
- **Tema claro/oscuro desde `Tenant.themeMode`**, aplicado por `ThemeApplier` (`data-theme` + `--tenant-primary` desde `Tenant.primaryColor`) sobre variables CSS en `src/app/globals.css`:
  - Claro: `--bg: #FCFAF8`, `--surface: #FFFFFF`, `--ink: #140F1F`, acento `#FEDB71` (o `primaryColor`), texto sobre acento `#140F1F`.
  - Oscuro: `--bg: #0F0E13`, `--surface: #18161F`, `--line: #2A2636`, `--ink: #F8F7FA`, acento `#FEDB71` (o `primaryColor`).
  - Nunca hardcodear colores en componentes: usar `--bg`, `--surface`, `--surface-2`, `--line`, `--ink`, `--muted`, `--accent`, `--accent-ink`, `--danger`, `--ok`.
- **Venta rápida (Search-First) — orden obligatorio** en `src/ui/pos/PosScreen.js` (componentes conceptuales `SearchBar`, `ProductComposer`, `OrderTree`, `CheckoutBar`):
  1. Buscador principal tipo píldora con autocompletado instantáneo (nombre/barcode; debounce corto + índice local, autofocus, Enter/escáner keyboard wedge) + filtro de categoría.
  2. Al seleccionar: composer inline con cantidad `+/-` grande, **sub-buscador de adiciones** (multi-add) y **observación del producto**; una sola acción clara para agregar.
  3. **Lista vertical de comanda agrupada por categoría en acordeón** (categoría > producto con qty/subtotal > detalle editable in-place: adiciones/observación). Sin grid de productos.
  4. **Selector de juego** (si `capabilities.usesGames`).
  5. **Mesa** (si `capabilities.usesTables`; default inteligente = última mesa).
  6. **Tipo de pedido** (`DINE_IN` / `TAKEAWAY` / `DELIVERY` + dirección solo si `usesDeliveryAddress`; default inteligente).
  7. **Observaciones generales**.
  8. Botón **`Guardar`** -> cobro aparte y rápido: `CASH`/`TRANSFER`/`CARD`/`MIXED`, efectivo recibido -> cambio automático; impresión térmica (`usesThermalPrint` + `branch.printerApi`) o compartir `wa.me` tras commit.
  - Rapidez: sin confirmaciones innecesarias (toast/undo donde sea seguro) y navegación por teclado/táctil.
- **PWA**: shell + catálogo en caché (`manifest.js`, `sw.js`, iconos 192/512). **Cola offline de ventas = mejora futura**; no implementarla sin actualizar este manifest.

## 6. Checklist de Consistencia (Para futuras tareas)

Antes de dar por terminada cualquier funcionalidad nueva, verificar:

1. Releí `MANIFEST.md`; no cambié arquitectura ni decisiones confirmadas sin proponer actualización; no hay lógica de negocio en handlers/UI ni TypeScript nuevo.
2. Toda consulta/escritura lleva `tenantId` (y `branchId` si aplica) vía `BaseRepository`/`ctx` + `tenant-guard`; ningún dato de scope viene del cliente.
3. Cero `if (negocio === ...)`: registry/strategies/pipeline/config resuelven capacidades; UI y CRUDs son declarativos.
4. Venta en `prisma.$transaction`: estrategia correcta (receta vs stock directo), `BLOCK`/`CLAMP_ZERO`, snapshot `unitPrice`, `InventoryMovement` y rollback total.
5. Precios: borrador -> publicación atómica + `PriceHistory`; ventas/reportes históricos usan `SaleProduct.unitPrice`.
6. Anulación: solo `ADMIN`, idempotente, `SALE_REVERSAL` / `VOID_SALE:<id>`, sin borrado físico e impacto de caja trazable.
7. RBAC en API **y** navegación; `WORKER` no ve totales, no descuenta, no anula/borra ventas ni cierra caja.
8. Caja separa `CASH`/`TRANSFER`/`CARD` (`MIXED` desglosado), calcula cambio `>= 0` y excluye `VOIDED`.
9. UI móvil `360–430px`, controles `>=44px`, tokens CSS de tema (sin colores fijos) y orden Search-First intacto.
10. Errores `{ error: { code, message, details } }` con `400/401/403/404/409`, y pasan `lint`, `build`, `test`, `test:integration`, `test:smoke` + los criterios de aceptación de §4.
