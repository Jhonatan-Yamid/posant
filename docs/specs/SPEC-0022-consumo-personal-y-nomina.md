# SPEC-0022 — Consumo personal y liquidación de nómina

- **Estado**: IMPLEMENTED
- **Fecha**: 2026-12-31
- **Supersedes**: —
- **Superseded by**: —
- **Fuente de verdad vigente**: `MANIFEST.md`

## Contexto y problema

El personal consume productos del negocio y requiere un descuento configurable, con control de deuda para descontar al liquidar nómina, sin que esas ventas inflen caja, totales del día ni reportes, y con exclusión de productos definidos por el administrador.

## Decisiones de diseño (confirmadas con el usuario)

- **Configuración (`ADMIN`)**: `Tenant.staffDiscountPercent` (0–100) en `/settings`; `Product.isStaffDiscountExempt` en el formulario de productos (UI habilitada en `SPEC-0024`).
- **Cálculo puro** (`calculateStaffSaleTotals`, `src/core/sales/pricing.js`): descuento aplicado **solo al precio base de productos no exentos** sobre el snapshot `SaleProduct.unitPrice`; **nunca** a adiciones. `subtotal` = suma de base + adiciones; `deuda` = `subtotal - descuento`.
- **Venta «Para mí»** (`Sale.isStaffSale`, `staffUserId`, `staffDiscountPercent`, `staffDiscountAmount`, `staffDebtAmount`): interruptor en paso 6 del POS (`WORKER`/`ADMIN`). Se crea con `status: OPEN`, `cashSessionId: null`, **sin pagos**, pero **descuente inventario en la misma transacción atómica** (`prisma.$transaction`, `BLOCK`/`CLAMP_ZERO`). No exige caja abierta. El total con descuento se registra como deuda/factura del trabajador.
- **Aislamiento financiero**: `getDailySalesTotals`, `listSales` (filtro `isStaffSale`), `report-service`, `expectedTotalsFromSales` y `paySale` excluyen/rechazan ventas de personal; `updateSale` las rechaza.
- **Deudas y liquidación**: `GET /api/staff-debts` (`staff:read`) devuelve facturas y saldo pendiente: `WORKER` solo las propias, `ADMIN` todas con filtro por usuario. `POST /api/staff-debts/:saleId/pay` (`staff:pay`, solo `ADMIN`) marca `staffDebtPaidAt`/`staffDebtPaidById` al liquidar nómina **sin convertir la venta en `PAID`**. Pantalla `/staff-debts` («Más > Consumo personal / Nómina») con detalle de factura, filtros y acción «Marcar pagado».
- **Anulación**: `voidSale` (`ADMIN`) repone stock y elimina la deuda activa al marcar `VOIDED`.
- **Migración**: `prisma/migrations/20261231150000_staff_consumption_and_payroll`.

## Criterios de aceptación

- Una venta «Para mí» no genera pagos ni cambia caja, totales del día ni reportes; sí descuenta inventario y genera deuda.
- El descuento ignora productos exentos y adiciones.
- `WORKER` solo ve sus propias facturas y no puede marcarlas pagadas; `ADMIN` ve todas y puede marcar pagado.
- Anular una factura de personal repone stock y elimina la deuda.
- `npm run lint`, `npm test`, `npm run build`, `test:integration`, `test:smoke` en verde.

## Historial

- 2026-12-31: APPROVED / IMPLEMENTED. Usuario confirmó: deuda a liquidar en nómina y solo ADMIN configura/marca pagado.
