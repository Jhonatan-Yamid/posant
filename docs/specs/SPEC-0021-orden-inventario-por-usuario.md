# SPEC-0021 — Orden personal de inventario por usuario

- **Estado**: IMPLEMENTED
- **Fecha**: 2026-12-31
- **Supersedes**: —
- **Superseded by**: —
- **Fuente de verdad vigente**: `MANIFEST.md`

## Contexto y problema

El listado de existencias se ordena siempre alfabéticamente. Cada persona organiza su conteo de forma distinta y necesita conservar su propio orden entre sesiones sin afectar a otros usuarios del tenant.

## Decisiones de diseño

- **Tabla `InventoryDisplayOrder`** (`prisma/migrations/20261231140000_inventory_display_order`): `tenantId`, `userId`, `targetType` (`CATEGORY` | `PRODUCT` | `INGREDIENT`), `targetId`, `position`, único por `(tenantId, userId, targetType, targetId)`. Aislada por `tenant-guard.js`.
- **Orden por defecto**: alfabético español (`localeCompare('es')`) con «Sin categoría» al final; se aplica el orden guardado solo a los ítems/categorías con fila para ese usuario, respetando el alfabético para los nuevos.
- **Endpoints**: `GET /api/inventory/order` (lectura), `POST /api/inventory/order` (guarda el orden completo en `$transaction`, valida duplicados), `DELETE /api/inventory/order` (restablece alfabético para el usuario). Permisos `inventory:read` / `inventory:adjust`.
- **UI** (`InventoryScreen.js`): botón «Ordenar» activa controles ▲/▼ para categorías y para cada ítem dentro de su categoría (móvil 360 px sin drag-and-drop), «Guardar orden» y «Restablecer». `GET /api/inventory` devuelve `hasCustomOrder`.

## Criterios de aceptación

- El orden de un usuario no afecta a otro usuario ni a otro tenant.
- Sin orden guardado, todo sigue alfabético con «Sin categoría» al final.
- «Restablecer» vuelve al orden alfabético.
- `npm run lint`, `npm test`, `npm run build`, `test:integration`, `test:smoke` en verde.

## Historial

- 2026-12-31: APPROVED / IMPLEMENTED. Solicitud: orden personalizado de inventario guardado por usuario.
