# SPEC-0015 — Listado seccionado por categorías en Productos e Ingredientes

- **Estado**: IMPLEMENTED
- **Fecha**: 2026-12-30
- **Supersedes**: —
- **Superseded by**: —
- **Fuente de verdad vigente**: `MANIFEST.md` (esta spec documenta intención, decisión e historial; si difieren, gana `MANIFEST.md`)

## Contexto y problema

En `/products` y `/ingredients`, `EntityManager` + `GenericDataTable` mostraban una lista plana paginada de 25 registros. Con catálogos reales (p. ej. 376 productos y 223 ingredientes tras la migración de Hierba Mala Gastrobar), navegar por páginas para encontrar y editar un ítem resultaba lento y poco práctico.

## Decisiones de diseño

- **Configuración declarativa en `entityConfig` (`src/config/entities/index.js`)**: se añade la propiedad opcional `groupBy: { key: 'category', emptyLabel: 'Sin categoría' }` y `defaultOrder: { name: 'asc' }` en `products` y `ingredients`, sin condicionales por nombre de entidad en componentes ni rutas.
- **Helper puro de dominio (`src/core/catalog/group-by-category.js`)**: `groupItemsByCategory(items, { key, emptyLabel })` agrupa los registros, ordena los nombres de categoría alfabéticamente en español (`localeCompare('es', { sensitivity: 'base' })`) dejando `emptyLabel` siempre al final, y ordena los ítems dentro de cada categoría por `name`.
- **Carga completa respetando el límite de la API**: cuando `entity.groupBy` está definido, `EntityManager` solicita las páginas necesarias con `limit=200` (el tope vigente en `MANIFEST.md` §3) hasta reunir `total`, sin modificar endpoints ni esquemas de BD. El resto de entidades conserva la paginación estándar de 25 registros.
- **Acordeón reutilizable en `GenericDataTable`**:
  - Cada categoría se renderiza como una sección colapsable con nombre, contador de ítems y chevron, manteniendo los tokens CSS de tema (`--surface`, `--surface2`, `--line`, `--ink`, `--muted`) y controles táctiles `>= 44px`.
  - Por defecto las categorías inician colapsadas para facilitar el escaneo rápido en móvil (`360–430px`) y escritorio.
  - Al escribir en el buscador (`q` no vacío), las categorías con coincidencias se expanden automáticamente para mostrar los resultados de inmediato.
  - Incluye botones compactos **Expandir todo / Contraer todo** cuando hay más de una categoría.
  - Reutiliza las mismas filas de tarjeta móvil y tabla de escritorio (editar, eliminar, copiar) dentro de cada categoría abierta y oculta el paginador inferior cuando está agrupado.

## Criterios de aceptación

- `/products` y `/ingredients` muestran sus registros agrupados en secciones colapsables por categoría con contador por grupo y orden alfabético (`Sin categoría` al final).
- Se cargan todos los registros del tenant (incluidos catálogos > 200 ítems) respetando `limit=200` por petición.
- Buscar filtra y expande automáticamente las categorías que tienen coincidencias.
- Editar y eliminar desde dentro de una categoría funciona igual y recarga la lista conservando la agrupación.
- Las demás entidades (`categories`, `providers`, `games`, `alerts`, `users`, `branches`) siguen usando la lista plana paginada sin cambios.
- `npm test`, `npm run lint` y `npm run build` pasan sin errores.

## Historial

- 2026-12-30: APPROVED & IMPLEMENTED. Spec creada e implementada siguiendo `MANIFEST.md` (helper puro `group-by-category.js`, `groupBy` declarativo en `entityConfig`, carga multipágina en `EntityManager`, acordeón reutilizable en `GenericDataTable` y pruebas unitarias).
