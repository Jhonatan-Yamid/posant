# SPEC-0020 — Receta abierta en Productos y vista en modal

- **Estado**: IMPLEMENTED
- **Fecha**: 2026-12-31
- **Supersedes**: —
- **Superseded by**: —
- **Fuente de verdad vigente**: `MANIFEST.md`

## Contexto y problema

Los productos tienen una receta estructurada de ingredientes (para descontar stock), pero no un espacio abierto para escribir la preparación (pasos, proporciones, notas de cocina), ni una forma rápida de consultarla desde el listado. (El listado seccionado por categorías ya quedó cubierto por `SPEC-0016`.)

## Decisiones de diseño

- **Campo libre `Product.preparationRecipe`** (`String? @db.Text`, hasta 10 000 caracteres), independiente de `ProductIngredient` y de `description`; editable en el formulario de productos.
- **Acción «Ver receta»** en `GenericDataTable` (`entity.showRecipe = true`): abre modal de solo lectura con nombre/categoría, texto libre de preparación y lista de ingredientes estructurados con cantidades y unidades.
- **Serialize**: `entities.products.serialize` incluye `ingredients` resumidos (`name`, `typeUnity`, `quantity`) para la vista sin consultas adicionales.

## Criterios de aceptación

- Crear/editar producto permite guardar texto libre de preparación.
- El listado de productos muestra botón «Ver receta» que abre el modal con preparación e ingredientes.
- `npm run lint`, `npm test`, `npm run build` en verde.

## Historial

- 2026-12-31: APPROVED. Usuario solicita campo abierto de receta y vista en modal desde la lista.
