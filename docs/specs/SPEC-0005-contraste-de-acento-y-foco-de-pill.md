# SPEC-0005 — Contraste adaptativo del color principal y foco redondeado en `.pill`

- **Estado**: IMPLEMENTED
- **Fecha**: 2026-12-28
- **Supersedes**: ninguna (refina `MANIFEST.md` §5)
- **Superseded by**: —
- **Fuente de verdad vigente**: `MANIFEST.md` (esta spec documenta intención, decisión e historial; si difieren, gana `MANIFEST.md`)

## Contexto y problema

1. `--accent-ink` estaba fijo en `#140F1F` para ambos temas. Al elegir en Ajustes un `primaryColor` medio u oscuro, el texto negro sobre botones, chips y controles con acento pierde legibilidad.
2. El foco del buscador principal (y del sub-buscador de adiciones) dibujaba un contorno cuadrado dentro de la píldora, porque `input:focus-visible` aplicaba `outline` al input sin radio de borde, a diferencia de los campos `rounded-2xl` cuyo contorno sigue su radio.

## Alcance

**In scope**
- Calcular `--accent-ink` en `src/ui/layout/ThemeApplier.js` a partir de `primaryColor` mediante luminancia relativa y ratio de contraste WCAG: `#140F1F` si el acento es claro (contrasta más con tinta oscura), `#FFFFFF` si es medio/oscuro (contrasta más con blanco). Sin tocar `--tenant-primary` ni los demás tokens.
- Mover el anillo de foco de los inputs dentro de `.pill` al contenedor `.pill:focus-within`, para que el `outline` siga `border-radius: 9999px`; los controles internos dejan su `outline` en `none` y se evita el cuadrado.
- Aplicación global: afecta a todos los `.pill` y a todos los textos con `text-accentink` sin lógica por tipo de negocio ni colores hardcodeados en componentes.

**Out of scope**
- Cambios en la paleta base de temas claro/oscuro, en el selector de color de Ajustes ni en la validación Zod de `primaryColor` (`^#[0-9a-fA-F]{6}$`).
- Cambios en inventario, ventas, caja, RBAC ni esquema de datos.

## Decisión de arquitectura y alternativas descartadas

| Decisión | Justificación |
|---|---|
| **Contraste WCAG relativo (luminancia) en `ThemeApplier`** | Es puro, determinista, no añade dependencias y garantiza legibilidad para cualquier hex válido; `#FEDB71` conserva tinta oscura, un azul/marrón medio u oscuro pasa a tinta blanca. |
| **`--accent-ink` como variable CSS** | Un único punto de cambio alimenta `text-accentink` en toda la UI, cumpliendo la regla de tokens de `MANIFEST.md` §5. |
| **`.pill:focus-within`** | El anillo sigue el radio real de la píldora, cubre tanto `.pill` usado como wrapper (buscador, adiciones, tablas) como `.pill` aplicado directamente a un input (reportes, ventas), sin duplicar contornos. |

Alternativas descartadas:
- **Fijar `#FFFFFF` para todos los acentos**: rompe el contraste con el acento claro por defecto `#FEDB71`.
- **Añadir `rounded-full` al input del buscador**: dibujaría un segundo óvalo anidado dentro de la píldora en lugar de resaltar el control completo.
- **Reglas de foco específicas por pantalla**: duplica CSS y deja otros `.pill` sin corregir.

## Impacto en `MANIFEST.md`

Aplicado **antes** de escribir código en:
- **§5**: `--accent-ink` adaptativo por contraste WCAG desde `ThemeApplier` y foco visible `.pill:focus-within`.
- **§6**: ítem 14 del checklist.

## Diseño de implementación

### `src/lib/theme.js` + `src/ui/layout/ThemeApplier.js`
- Helper puro `accentInkFor(hex)` en `src/lib/theme.js`: canal `c/255` -> `c <= 0.03928 ? c/12.92 : ((c + 0.055)/1.055) ** 2.4`; `L = 0.2126*r + 0.7152*g + 0.0722*b`; `contrast(l1, l2) = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)`; devuelve `#FFFFFF` si `contrast(L, lum('#FFFFFF')) >= contrast(L, lum('#140F1F'))`, si no `#140F1F`.
- Al aplicar `primaryColor` válido: `root.style.setProperty('--tenant-primary', primaryColor)` y `root.style.setProperty('--accent-ink', accentInkFor(primaryColor))`.

### `src/app/globals.css`
- Mantener `input:focus-visible, select:focus-visible, textarea:focus-visible, button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }` para el resto de controles.
- Añadir `.pill:focus-within { outline: 2px solid var(--accent); outline-offset: 2px; }` y `.pill input:focus-visible, .pill select:focus-visible, .pill textarea:focus-visible, .pill button:focus-visible { outline: none; }`.

## Criterios de aceptación

1. Con `#FEDB71` (o cualquier acento claro) el texto sobre acento sigue siendo `#140F1F`; con un acento medio/oscuro (ej. `#2563EB`, `#6D4C41`) pasa a `#FFFFFF` y es legible en botones, chips y controles.
2. Al enfocar el buscador de `/pos` (y el sub-buscador de adiciones), el anillo de foco sigue la forma redondeada de la píldora, sin contorno cuadrado interno; los demás campos conservan su foco actual.
3. Sin regresión en Search-First, comanda por unidad, chips, temas claro/oscuro ni `primaryColor` guardado en Ajustes.

## Verificación

`npm run lint`, `npm run build`, `npm test`, `npm run test:integration`, `npm run test:smoke` y comprobación en navegador: cambiar `primaryColor` a un tono medio/oscuro en Ajustes, verificar `--accent-ink` y contraste en `/pos`, y comprobar el anillo de foco del buscador frente a otros campos.

## Historial

| Fecha | Cambio | Estado |
|---|---|---|
| 2026-12-28 | Spec aprobada tras reportar texto negro poco legible sobre acento oscuro y foco cuadrado en el buscador | APPROVED |
| 2026-12-28 | Implementada (`src/lib/theme.js`, `ThemeApplier.js`, `globals.css`) y verificada con el acento `#2563eb` en vivo: `--accent-ink: #FFFFFF` (contraste 4.86:1) y foco redondeado `9999px` en `.pill:focus-within`; `lint`, `build`, `npm test` (14/14), `test:integration` (18/18) y `test:smoke` (6/6) | IMPLEMENTED |
