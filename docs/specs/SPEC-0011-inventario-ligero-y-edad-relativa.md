# SPEC-0011 — Existencias de peso visual ligero con edad relativa

- **Estado**: IMPLEMENTED
- **Fecha**: 2026-12-30
- **Supersedes**: `MANIFEST.md` §5 y §6 ítem 19 sobre la presentación de cada ítem en «Existencias» de `SPEC-0010`
- **Superseded by**: —
- **Fuente de verdad vigente**: `MANIFEST.md` (esta spec documenta intención, decisión e historial; si difieren, gana `MANIFEST.md`)

## Contexto y problema

En `SPEC-0010` cada ítem ajustable se renderizó dentro de una tarjeta (`rounded-2xl bg-surface2 border border-line p-2.5`) con nombre, fecha/hora completa de actualización, unidad y campo. En pantalla el conjunto se siente cargado y la fecha/hora larga hace ruido al revisar o capturar varias existencias seguidas.

## Decisiones confirmadas con el usuario

- **Sin tarjeta por ítem**: se elimina el contenedor con fondo/borde/relleno de cada ítem; se conserva el grid de **3 columnas** por categoría y el espaciado entre celdas.
- **Primer renglón**: **nombre a la izquierda** (en rojo mientras quede pendiente por guardar) y **edad relativa pequeña a la derecha** (`(hoy)`, `(1 día)`, `(10 días)`), calculada desde `lastUpdatedAt`.
- **Segundo renglón**: unidad de medida pequeña.
- **Tercer renglón**: campo editable de cantidad (enteros, decimales o `0`; sin texto ni negativos).
- La fecha/hora exacta, el autor y la referencia siguen disponibles en el **log del kardex**; no se pierde trazabilidad. Backend, esquemas, permisos y flujo de guardado masivo atómico de `SPEC-0010` no cambian.

## Diseño técnico

- `src/lib/relative-age.js`: helper puro `formatRelativeAge(value, now = Date.now())` que devuelve `(hoy)` para menos de 24 h, `(1 día)` para 1 día y `(N días)` en adelante, o `—` si no hay fecha válida. Días = `Math.floor((now - timestamp) / 86400000)` acotado a `>= 0`; sin lógica de negocio ni formato de fecha local.
- `src/ui/inventory/InventoryScreen.js`: sustituye `formatTime` por `formatRelativeAge` y reemplaza la tarjeta por un bloque `space-y-0.5` con fila `flex items-baseline justify-between` (nombre `truncate` a la izquierda, edad `text-right shrink-0` a la derecha), renglón de unidad y campo; mantiene `aria-label`, validación de pendientes y guardado único.
- `tests/posant.test.mjs`: pruebas unitarias del helper (hoy, 1 día, 10 días, sin fecha, fecha inválida y fecha futura).

## Criterios de aceptación

- En `/inventory` al abrir una categoría no hay tarjeta con fondo/borde alrededor de cada ítem y se mantienen 3 columnas.
- Cada ítem muestra nombre a la izquierda, `(hoy)`/`(1 día)`/`(N días)` a la derecha, unidad debajo y campo debajo; no aparece fecha/hora larga en «Existencias».
- El título sigue en rojo mientras haya pendientes y «Guardar cambios» envía una sola petición `POST /api/inventory/bulk-adjust`.
- El log del kardex conserva autor, hora exacta, referencia y deltas rojo/verde.
- `npm run lint`, `npm run build`, `npm test`, `npm run test:integration` y `npm run test:smoke` en verde, y revisión visual en navegador.

## Historial

- 2026-12-30: APPROVED. Usuario solicita reducir el peso visual de los ítems de inventario: sin tarjeta, edad relativa a la izquierda, título a la derecha, unidad y campo en renglones siguientes.
- 2026-12-30: IMPLEMENTED. `src/lib/relative-age.js` + `InventoryScreen.js` sin tarjeta por ítem; verificación completa (`lint`, `build`, `npm test` 28/28, `test:integration` 30/30, `test:smoke` 6/6) y comprobación en navegador del grid de 3 columnas sin fondo/borde por ítem, nombre a la izquierda en rojo al quedar pendiente, `(hoy)` a la derecha, unidad y campo debajo, y kardex con hora exacta intacta.
- 2026-12-30: Ajuste solicitado por el usuario: se invierten los lados del primer renglón (nombre a la izquierda, edad relativa corta a la derecha), manteniendo peso visual ligero, unidad y campo debajo.
