# SPEC-0023 — Stock directo explícito por producto

- **Estado**: IMPLEMENTED
- **Fecha**: 2027-01-02
- **Supersedes**: —
- **Superseded by**: —
- **Fuente de verdad vigente**: `MANIFEST.md`

## Contexto y problema

Antes, en modo `RECIPE_FIRST_ELSE_DIRECT` todo producto sin ingredientes asociados descontaba `Product.stock`. Hay productos que no tienen receta **ni** manejo de stock (por ejemplo los maicitos, de preparación inmediata y control interno), por lo que fallaban por «Stock insuficiente» o generaban movimientos de inventario sin sentido.

## Decisiones de diseño (confirmadas con el usuario)

- **`Product.hasDirectStock Boolean @default(false)`**: flag explícito «Stock directo (sin receta de ingredientes)» en el formulario de productos (`commonProductFields`) y columna «Stock directo» en el listado.
- **Estrategia `RECIPE_FIRST_ELSE_DIRECT`** (`src/modules/strategies/inventory/index.js`):
  1. Con receta (`ProductIngredient`) → descuenta ingredientes (sin cambios).
  2. Sin receta y `hasDirectStock = true` → descuenta `Product.stock` con `BLOCK`/`CLAMP_ZERO` y `InventoryMovement`.
  3. Sin receta y `hasDirectStock = false` → **no genera requerimiento de inventario ni movimiento** (control interno, nunca bloquea la venta por stock).
  - El modo `DIRECT_ONLY` (perfil `FRUVER`) se mantiene intacto: todos sus productos son de stock directo.
- **CRUD y auditoría**: `productSchema` expone `hasDirectStock` (default `false`); `catalog-service` rechaza marcar stock directo en un producto con receta y fuerza `stock = 0`, `minStock = 0`, `inventoryCategoryId = null` cuando el flag es `false`. `assertAdjustableProduct` rechaza ajustes manuales/masivos de stock sobre productos sin stock directo, y `getInventoryOverview` los excluye. El POS muestra «Receta», «Stock N» o «Sin control de stock».
- **Migración y backfill en pdn** (`prisma/migrations/20261231160000_product_explicit_direct_stock`): añade la columna y marca `hasDirectStock = true` **solo** a los productos sin receta de las categorías de menú `Licores` y `Cerveza Artesanal` o de la categoría de inventario `Gaseosas` (147 productos en pdn). Resto del catálogo queda en `false` hasta marcarlo explícitamente.
- **Corrección del 403 «No tiene permisos para esta acción» al crear venta desde POS**: `PosScreen` envía `unitPrice` en cada ítem (snapshot del precio del catálogo) y `loadEnrichedItems` (`src/application/sales/sale-service.js`) exigía `sales:discount` (solo `ADMIN`) a todo `unitPrice != null`, bloqueando a `WORKER`. Ahora el permiso de descuento solo se exige cuando `unitPrice` **difiere** del precio de catálogo (`> 0.001`), preservando la regla de que solo `ADMIN` puede alterar precios o aplicar `discountPercent`. Adicionalmente, `getContext()` solo toma la rama `SUPERADMIN` cuando la cookie no tiene `tenantId`; si una cookie conserva `role: SUPERADMIN` con `tenantId`, se revalida el rol real contra BD en la rama tenant.

## Criterios de aceptación

- Un producto sin ingredientes ni `hasDirectStock` se vende sin descontar stock ni generar `InventoryMovement`, y no aparece en existencias ni admite ajuste.
- Un producto con `hasDirectStock = true` descuenta `Product.stock` y se revierte al anular la venta (`SALE_REVERSAL`).
- Un producto con receta nunca puede marcar `hasDirectStock`.
- En pdn, los 147 productos de Licores, Cerveza Artesanal y Gaseosas quedan con `hasDirectStock = true`.
- `WORKER` puede crear/editar ventas enviando `unitPrice = product.price`, pero recibe 403 si envía un `unitPrice` distinto o `discountPercent > 0`.
- `npm run lint`, `npm test`, `npm run build`, `test:integration`, `test:smoke` en verde.

## Historial

- 2027-01-02: APPROVED / IMPLEMENTED. Usuario pidió stock directo explícito por producto y activarlo en licores, gaseosas y cervezas artesanales de pdn.
