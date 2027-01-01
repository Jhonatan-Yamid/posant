# SPEC-0019 — Error visible en POS al guardar

- **Estado**: IMPLEMENTED
- **Fecha**: 2026-12-31
- **Supersedes**: —
- **Superseded by**: —
- **Fuente de verdad vigente**: `MANIFEST.md`

## Contexto y problema

En `/pos`, al guardar una comanda con error, el aviso `notice` se renderizaba arriba del formulario, obligando a desplazarse manualmente al inicio.

## Decisiones de diseño

- El bloque `notice` se vuelve **sticky** (`sticky top-2 z-20`) con `role=alert` para errores, se desplaza automáticamente a la vista (`scrollIntoView`) cuando aparece un error y conserva botón de cierre.
- Los avisos de éxito/aviso se ocultan automáticamente tras 5 s; los errores permanecen hasta corregir o cerrar.

## Criterios de aceptación

- Un error al guardar se ve de inmediato sin desplazarse manualmente.
- El mensaje no desaparece solo y se puede cerrar.
- `npm run lint` y `npm run build` en verde.

## Historial

- 2026-12-31: APPROVED. Usuario reporta que el error aparece arriba y hay que subir para verlo.
