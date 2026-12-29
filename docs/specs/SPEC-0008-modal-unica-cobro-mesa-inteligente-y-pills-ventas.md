# SPEC-0008 — Modal única de cobro/consulta, mesa inteligente y pills de ventas

- **Estado**: IMPLEMENTED
- **Fecha**: 2026-12-29
- **Supersedes**: reemplaza el bloque de cobro inline de `src/ui/pos/PosScreen.js` y el modal `paying` de `src/ui/sales/SalesScreen.js`; ajusta el orden del campo de mesa definido en `SPEC-0004` (§5)
- **Superseded by**: —
- **Fuente de verdad vigente**: `MANIFEST.md` (esta spec documenta intención, decisión e historial; si difieren, gana `MANIFEST.md`)

## Contexto y problema

1. Había **dos implementaciones distintas** para cobrar: el bloque inline al final de `/pos` y un modal mínimo en `/sales` (que solo pedía efectivo recibido). Cualquier cambio de cobro debía hacerse dos veces.
2. El resumen repetía unidades idénticas (`1×`, `1×`, `1×`) en lugar de agrupar las iguales por categoría, y no mostraba mesa/referencia, juego de mesa, tipo de pedido, dirección ni observaciones generales.
3. El descuento se decidía al crear la venta en `/pos`, pero el negocio decide el descuento **al cobrar**. Además los campos de dinero no mostraban puntos de miles y el pago mixto no ofrecía autocompletar la transferencia a partir del efectivo.
4. El campo «Número de mesa» aparecía antes del tipo de pedido, autocompletaba con la última mesa (más lento cuando se arranca vacío) y no servía para identificar pedidos «Para llevar» con texto libre que debía imprimirse.
5. `/sales` mezclaba ventas abiertas, cobradas y anuladas sin separación visual.

## Alcance

**In scope**
- Helper puro `src/core/sales/table-reference.js` (normalización y validación de `Sale.table` por `OrderType` y `usesTables`), usado por UI, `sale-service.js` e impresión térmica.
- `saleSchema.table` ampliado a 120 caracteres (sin migración: `Sale.table` ya es `String`); validación en `createSale` y `updateSale` (`400` si falta mesa en `DINE_IN`/`MIXED` con mesas habilitadas).
- `formatComanda`, `formatTicket` y `buildWhatsAppLink`: impresión de la referencia/mesa guardada en todos los tickets.
- Componente único `src/ui/sales/SaleCheckoutModal.js` usado por `/pos` y `/sales`, con resumen agrupado, ficha del pedido, descuento `%` solo al cobrar, formato de miles visual, pago mixto con autocompletado no bloqueante, modo consulta y acciones de `/sales`.
- Helper puro de agrupación `src/core/sales/sale-summary.js` ( agrupar por `(productId, unitPrice, adiciones, observación)` y ordenar por categoría/nombre).
- `/pos`: orden `Tipo de pedido → Número de mesa → Observaciones generales`, campo «En mesa» arranca vacío (sin última mesa), `TAKEAWAY` con prefijo `Para llevar` + texto libre y preview, `DELIVERY` oculta el campo, `discountPercent: 0` al crear/editar.
- `/sales`: 3 pills (`Ventas activas`, `Cobradas`, `Anuladas`) con contador y filtrado en cliente; clic en cualquier venta abre la modal única.
- Tests unitarios y de integración nuevos.

**Out of scope**
- Cambios de esquema Prisma o migraciones nuevas.
- Modificar RBAC, inventario, caja, reportes ni el día operativo `05:00–05:00` (`SPEC-0007`).
- Agregar descuento en la creación/edición de comandas.

## Decisión de arquitectura y alternativas descartadas

| Decisión | Justificación |
|---|---|
| **Un solo componente `SaleCheckoutModal`** para `/pos` y `/sales` | Requisito del usuario: «reusar la misma modal»; evita divergencia de cobro. |
| **Agrupación por `(productId, unitPrice, adiciones, observación)`** | Suma solo ítems realmente idénticos; cualquier adición u observación distinta conserva su propia línea y detalle. |
| **Descuento enviado a `POST /api/sales/:id/pay`** | `paySale` ya valida `sales:discount` (`ADMIN`) y recalcula totales dentro de la transacción; la decisión se toma al cobrar. |
| **Helper puro de mesa compartido** | Misma normalización en UI, servicio y ticket, sin duplicar reglas de negocio en handlers ni componentes. |
| **Formato de miles solo en la capa visual** | `inputMode="numeric"` con texto `50.000`; `Number` entero limpio hacia la API. |
| **Autocompletado `Transferencia = máx(0, total − efectivo − datáfono)` al editar Efectivo** | Respeta un datáfono ya escrito y nunca sobrescribe ediciones manuales posteriores de Transferencia o Datáfono. |

Alternativas descartadas:
- **Autocompletar «En mesa» con la última mesa**: descartada por el usuario («es más rápido que arranque vacío»).
- **Obligar mesa en `DELIVERY` o `TAKEAWAY`**: descartada; `-` solo `DINE_IN`/`MIXED` exigen mesa, `DELIVERY` oculta el campo y `TAKEAWAY` agrega prefijo.
- **Modales separados para cobro y consulta**: descartada; la misma modal cambia botones según `status` y `showOrderActions`.

## Impacto en `MANIFEST.md`

Aplicado **antes** de escribir código en §4, §5 y §6 (ítem 17).

## Diseño de implementación

- `src/core/sales/table-reference.js`: `normalizeTableReference({ orderType, table, usesTables })` devuelve `{ value, error, placeholder, prefix }`; reglas `DINE_IN`/`MIXED` (no vacío), `TAKEAWAY` (`Para llevar` + texto extra sin duplicar prefijo), `DELIVERY` (`''`), sin mesas (`''`). `formatTableLine(table)` para comanda/ticket/WhatsApp.
- `src/core/sales/sale-summary.js`: `groupSaleProducts(products)` → grupos ordenados por `category` y `productName`, cada uno con `quantity`, `unitPrice`, `additions`, `observation`, `lineTotal` y `key`.
- `src/ui/sales/SaleCheckoutModal.js`: `formatThousands`/`parseThousands` para inputs; `discountPercent` local; `calculateSaleTotals` + `calculateChange` del core para vista previa; `paymentType` y `payments` en orden `CASH`, `TRANSFER`, `CARD`; `paySale` vía `/api/sales/:id/pay`; Ticket/WhatsApp vía `/api/sales/:id/ticket`; `onEditOrder` y `onVoid` desde `/sales`.
- `src/ui/pos/PosScreen.js`: elimina bloque de cobro inline y campo de descuento de «Cierre de comanda»; usa `SaleCheckoutModal` tras `Guardar`.
- `src/ui/sales/SalesScreen.js`: elimina modal `paying`; pills y `SaleCheckoutModal`.

## Criterios de aceptación

1. `DINE_IN`/`MIXED` sin mesa → `400` en API y aviso en UI; en `DINE_IN` el campo inicia vacío. `DELIVERY` oculta el campo y guarda `""`. `TAKEAWAY` guarda `"Para llevar señor chaqueta roja"` y eso mismo aparece en comanda, ticket y WhatsApp.
2. El resumen de la modal agrupa unidades idénticas (`3 × Hamburguesa Clásica`) por categoría y separa variantes con adiciones u observación diferente, mostrando mesa/referencia, juego, tipo de pedido, dirección si `Domicilio` y observaciones generales.
3. El descuento `%` solo existe en la modal de cobro (`ADMIN`), actualiza en vivo el precio final y se persiste en `/pay`; `WORKER` recibe `403` si intenta aplicarlo.
4. Los campos de dinero muestran puntos de miles y envían enteros; en mixto el orden es Efectivo → Transferencia → Datáfono, editar Efectivo autocompleta Transferencia respetando Datáfono sin bloquear edición manual.
5. En `/sales` las 3 pills filtran `OPEN`/`PAID`/`VOIDED` y cualquier venta abre la modal única (modo consulta en `PAID`/`VOIDED`, con `Editar comanda` y `Anular` donde aplique).
6. Pasan `npm run lint`, `npm run build`, `npm test`, `npm run test:integration` y `npm run test:smoke`.

## Historial

| Fecha | Cambio | Estado |
|---|---|---|
| 2026-12-29 | Spec aprobada tras confirmar con el usuario: mesa obligatoria solo en En mesa/Mixto, «Para llevar» con prefijo y texto libre impreso, «En mesa» arranca vacío (sin última mesa), consulta en la misma modal para cobradas/anuladas, autocompletado que respeta Datáfono, puntos en todos los campos de dinero | APPROVED |
| 2026-12-29 | Implementada y verificada: `lint` OK, `build` OK (45/45 páginas), unit 21/21, integración 23/23 y smoke 6/6 contra servidor local + MariaDB | IMPLEMENTED |
