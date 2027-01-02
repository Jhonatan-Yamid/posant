# SPEC-0025 — Categoría de inventario y stock propio solo con stock directo

- **Estado**: IMPLEMENTED
- **Fecha**: 2027-01-02
- **Supersedes**: —
- **Superseded by**: —
- **Fuente de verdad vigente**: `MANIFEST.md`

## Contexto y problema

Tras `SPEC-0023`, `Product.hasDirectStock` distingue los productos con stock directo de los productos de control interno (sin ingredientes, sin flag). Sin embargo, el formulario de Productos (`GenericFormModal`) seguía mostrando **Stock**, **Stock mínimo**, **Categoría de inventario** y **Unidad de inventario** a todo producto sin receta, y el texto informativo decía «Sin receta: se descontará stock directo del producto», induciendo a capturar una categoría de inventario en productos que no la usan.

## Decisiones de diseño

- En `GenericFormModal.js`, los campos de inventario (`stock`, `minStock`, `inventoryCategoryId`, `typeUnity`) se ocultan cuando **hay receta** o cuando **`hasDirectStock` es `false`**; en ese caso el payload enviado fuerza `stock = 0`, `minStock = 0`, `inventoryCategoryId = null`.
- Textos informativos actualizados según los tres casos: con receta (stock por ingredientes), sin receta + stock directo (descuenta `Product.stock`), sin receta + sin stock directo (control interno, sin inventario).
- El backend `catalog-service` ya garantiza la misma regla en `createProduct`/`updateProduct` (`inventoryCategoryId: null` cuando `!directStock`), sin cambio de BD.
- `productSchema` no acepta edición manual de `rappiPrice` (ver `SPEC-0026`).

## Criterios de aceptación

- Al editar un producto sin `hasDirectStock`, no se muestran los campos de inventario y no se persiste `inventoryCategoryId`.
- Al marcar «Stock directo» aparecen `Stock`, `Stock mínimo`, `Categoría de inventario` y `Unidad de inventario`.
- Un producto con receta tampoco muestra ni persiste campos de stock propio.
- `npm run lint`, `npm test`, `npm run build`, `test:integration`, `test:smoke` en verde.

## Historial

- 2027-01-02: APPROVED / IMPLEMENTED. El usuario señaló que la categoría de inventario no debe ser obligatoria ni capturarse cuando el producto no tiene stock directo.
