# POSANT — Plan de Arquitectura y Ejecución

## Decisiones confirmadas
- Auth: **NextAuth (Credentials propio)**.
- Unicidad usuario: **por tenant (SaaS real)** (`@@unique([tenantId,email])`, `@@unique([tenantId,username])`).
- Config tienda: nombre/NIT/logo/tema/política stock en `Tenant`; dirección/teléfono/impresora en `Branch`.
- Política stock en 0 por defecto: **BLOCK**.
- Anulación venta: **composición actual + auditoría** (`InventoryMovement SALE_REVERSAL`, `VOID_SALE:<id>`), idempotente.
- PWA: **shell + catálogo**. Cola offline de ventas = **mejora futura**.

## Stack
- Next.js App Router (JS; TS solo config si aplica) + React.
- Prisma ORM + MySQL/MariaDB.
- NextAuth Credentials + bcrypt.
- Zod + React Hook Form.
- PWA (manifest + service worker) shell/catalog cache.
- Clean Architecture: `core` (dominio/ports) -> `application` (casos de uso) -> `infrastructure` (adapters) -> `app/ui`.

## Estructura
```text
src/
  app/ (auth)/(app)/ api/
  core/ tenancy auth catalog sales inventory pricing cash ports
  application/ sales inventory pricing providers cash
  infrastructure/ db/prisma printers whatsapp pwa
  modules/ registry strategies pipelines profiles
  ui/ data-table form-modal pos layout
  config/ permissions entities
  lib/
prisma/ schema.prisma seed.js
public/ manifest icons sw
```

## Patrones (sin if/else por negocio)
- **CapabilityRegistry**: resuelve capacidades por `tenant.type/capabilities` (`usesTables`, `usesModifiers`, `usesKitchenNotes`, `usesDeliveryAddress`, `usesGames`, `inventoryMode`, `usesCashSession`, `usesThermalPrint`). Único punto de resolución.
- **InventoryStrategy**: `RECIPE_FIRST_ELSE_DIRECT` y `DIRECT_ONLY` seleccionadas por registry.
- **SalePipeline**: hooks `validate -> persist -> inventory -> afterCommit(print/notify)`.
- **CrudFactory**: `entityConfig` declarativo + `BaseRepository` + handlers uniformes.

## Multitenencia y seguridad
- `TenantContext` desde sesión (tenantId, branchId, userId, role).
- `BaseRepository` inyecta `tenantId` (y `branchId` cuando aplique) en toda operación; defensa en profundidad con helper de scope.
- Guards: `requireAuth`, `requireRole`, `requirePermission`.
- Matriz: ADMIN total. WORKER solo inventario(ver/ajustar limitado) + ventas(crear/actualizar/ver/imprimir/compartir). Bloquea productos/ingredientes/proveedores/reportes/config/descuento/delete-sale/totales-cierre.

## Modelo de datos (base + ajustes)
Basado en `db.txt` con ajustes:
- `User`: `@@unique([tenantId,email])`, `@@unique([tenantId,username])` (SaaS).
- `Tenant`: branding/política (ya incluye theme/stock policy/capabilities).
- `Branch`: dirección/teléfono/printerApi operativos.
- `Product`: `@@index([tenantId,barcode])` + validación unicidad por tenant en app.
- `ProductIngredient`: validación same-tenant en app.
- `InventoryMovement`: incluye `saleId`, `createdById` (auditoría/traza).
- `Sale`: `voidedById` auditable, índices día/estado.
- `CashRegisterSession`: estado derivado por `closedAt` (+ campos declared/expected).
- `Utils`: tenant-scoped o removido de uso (no crítico).
- Mantiene `PriceDraftBatch/ProductPriceDraft/PriceHistory` inmutables.

## Flujos transaccionales
### Venta (atómica)
- Tx: cargar productos/recetas/stock scoped.
- Estrategia inventario (receta primero si existe, si no directo).
- `BLOCK` si falta stock -> 409 con detalle; `CLAMP_ZERO` solo si política lo configura.
- Crear Sale/SaleProducts/Additions/Payments (snapshot `unitPrice`), calcular cambio.
- Descontar stock + `InventoryMovement` `SALE_DEDUCTION` ref `SALE:<id>`.

### Void/Anulación (ADMIN, idempotente)
- Tx: leer venta scoped; si `VOIDED` o `stockReversed` -> 409.
- Reponer por composición actual (receta actual; snapshot mejora futura).
- `InventoryMovement` `SALE_REVERSAL` ref `VOID_SALE:<id>`.
- Marcar `VOIDED`, `voidedAt/by/reason`, `stockReversed=true`.
- Recalcular impacto de caja/sesión si aplica (trazable).

### Publicación precios (atómica)
- Tx: batch DRAFT -> update Product price/rappiPrice -> insert PriceHistory -> batch PUBLISHED.
- Reportes/ventas históricas usan `SaleProduct.unitPrice`/totales guardados.

### Cierre de caja
- Sesión OPEN por sucursal; ventas pagadas vinculadas.
- Esperado por método (CASH/TRANSFER/CARD/MIXED desglosado) vs declarado; diferencia y notas.

## UI/UX (mobile-first)
- Claro principal: bg `#FCFAF8`, card `#FFFFFF`, text `#140F1F`, accent `#FEDB71` (texto sobre acento `#140F1F`).
- Oscuro: bg `#0F0E13`, card `#18161F`, border `#2A2636`, text `#F8F7FA`, accent `#FEDB71`.
- Bordes 2xl/3xl, sombras suaves, controles >=44px.
- BottomNav móvil: Ventas, Caja/Mesas, Inventario, Más.
- GenericDataTable -> cards compactas en móvil / tabla en desktop.
- POS search-first: buscador pill (nombre/barcode) -> composer inline (qty, adiciones multi, observación) -> árbol comanda por categoría > producto > detalle.
- Cierre comanda (orden): juego, mesa, tipo pedido(+dirección), observación general, Guardar. Cobro con cambio automático.

## PWA
- Manifest + iconos + service worker.
- Cache: app shell + assets + catálogo de productos/categorías.
- Sin cola offline de ventas (mejora futura).

## Fases ejecutadas
1. Fundacion scaffold + dependencias.
2. Prisma schema/seed + cliente.
3. Auth NextAuth + tenancy + RBAC + base repo.
4. Registry/strategies/pipeline.
5. APIs CRUD + dominio (ventas/void/inventario/precios/caja/reportes).
6. UI mobile-first + POS search-first + módulos admin.
7. PWA + verificación build.
8. Defensa en profundidad: extensión Prisma `$extends` con `AsyncLocalStorage` (`tenant-guard.js`) que inyecta/valida `tenantId` (y `branchId`) en las consultas, activada por `getContext()`.
9. Verificación completa: build/lint, 10 pruebas unitarias, 8 criterios de aceptación en vivo y 6 smoke tests de flujos restantes.

## Verificación y arranque local
- Base de datos local: MariaDB 13.1 en `127.0.0.1:3306`, bases `posant` / `posant_shadow`, usuario `posant` (ver `.env.example` / `.env`).
- `.\node_modules\.bin\prisma migrate dev --name init --schema prisma/schema.prisma` → migración aplicada.
- `npm run db:seed` → tenants `hierba-mala` (RESTAURANT) y `fruver-demo` (FRUVER).
  - `admin@posant.demo` / `admin123` (ADMIN), `worker@posant.demo` / `worker123` (WORKER) en `hierba-mala`.
  - `admin@posant.demo` / `fruver123`, `worker@posant.demo` / `worker123` en `fruver-demo` (misma identidad, distinto tenant: unicidad por tenant).
- `npm run build`, `npm run lint`, `npm test` → 10/10 OK.
- Con `npm run start` activo: `npm run test:integration` → 8/8 OK; `npm run test:smoke` → 6/6 OK.
  - `WORKER` POST `/api/products` → 403; receta hamburguesa x2 con pan insuficiente → 409 con rollback total (`BLOCK`); cerveza sin receta descuenta 2 `Product.stock`; `$50.000` sobre `$38.500` → `changeAmount = 11500`; anulación ADMIN repone stock con `SALE_REVERSAL` / `VOID_SALE:<id>`; aislamiento entre tenants confirmado.
- Cola offline de ventas permanece explícitamente como mejora futura (PWA = shell + catálogo).
