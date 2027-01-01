# SPEC-0018 — Seguridad de sesión y baja lógica de usuarios

- **Estado**: IMPLEMENTED
- **Fecha**: 2026-12-31
- **Supersedes**: —
- **Superseded by**: —
- **Fuente de verdad vigente**: `MANIFEST.md`

## Contexto y problema

Hoy `DELETE /api/users/:id` borra físicamente al usuario y la cookie JWT de NextAuth (`maxAge` 12 h) se valida solo al hacer login: si un empleado renuncia y ya tenía sesión iniciada, podía seguir consumiendo la API hasta expirar el token. Además el borrado físico puede romper el historial (ventas, caja, movimientos).

## Decisiones de diseño

- **Baja lógica**: `DELETE /api/users/:id` desactiva (`isActive=false`) en lugar de borrar, conservando auditoría e historial; no permite desactivarse a uno mismo ni al último `ADMIN` activo; idempotente si ya estaba inactivo.
- **Invalidación real de sesión**: `getContext()` (`src/core/tenancy/context.js`) revalida en cada petición contra BD que el usuario siga existente, `isActive=true`, pertenezca al `tenantId` de la cookie y toma `role`, `defaultBranchId` y capacidades/tenant desde BD. Si no, `requireAuth()` devuelve `401` aunque la cookie JWT siga vigente. También se revalida `SUPERADMIN` activo.
- **UI**: en Usuarios la acción «Desactivar usuario» confirma que perderá el acceso de inmediato; el formulario permite reactivar marcando `Activo`.

## Criterios de aceptación

- Desactivar un usuario con sesión abierta bloquea de inmediato sus peticiones (`401`) y su login.
- El historial del usuario se conserva.
- No se puede desactivar al propio usuario ni al último ADMIN activo.
- `npm run lint`, `npm test`, `npm run build`, `test:integration`, `test:smoke` en verde.

## Historial

- 2026-12-31: APPROVED. Usuario pregunta cómo asegurar que al renunciar/borrar alguien no pueda ver datos con sesión cookie activa.
