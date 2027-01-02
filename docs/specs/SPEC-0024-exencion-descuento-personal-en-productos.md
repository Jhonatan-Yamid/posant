# SPEC-0024 — Exención de descuento de personal en el formulario de productos

- **Estado**: IMPLEMENTED
- **Fecha**: 2027-01-02
- **Supersedes**: —
- **Superseded by**: —
- **Fuente de verdad vigente**: `MANIFEST.md`

## Contexto y problema

`SPEC-0022` definía `Product.isStaffDiscountExempt` para excluir productos del descuento de personal en ventas «Para mí», pero el campo quedó solo en `productSchema`/API y no se expuso en la UI, por lo que un `ADMIN` no podía marcarlo desde Productos.

## Decisiones de diseño

- Se añade `{ name: 'isStaffDiscountExempt', label: 'Exento de descuento de personal', type: 'boolean', default: false }` a `commonProductFields` (`src/config/entities/index.js`) y la columna «Exento desc. personal» al listado de productos.
- Sin cambio de BD ni de cálculo: el flag ya existe en `Product`, `calculateStaffSaleTotals` ya lo respeta y `PATCH /api/products/:id` sigue siendo solo `ADMIN` (`products:update`).
- En el resumen «Para mí» del POS, los productos exentos no suman a `staffDiscountBase`; las adiciones nunca se descuentan.

## Criterios de aceptación

- `ADMIN` marca/desmarca «Exento de descuento de personal» en el formulario de Productos y ve el estado en el listado.
- `WORKER` recibe 403 al intentar modificar el flag.
- Una venta «Para mí» con un producto exento registra `staffDiscountAmount = 0` y `staffDebtAmount = precio`, sin afectar caja ni totales del día.
- `npm run lint`, `npm test`, `npm run build`, `test:integration`, `test:smoke` en verde.

## Historial

- 2027-01-02: APPROVED / IMPLEMENTED. El usuario preguntó cómo eximir productos del descuento de personal y pidió habilitarlo en la UI.
