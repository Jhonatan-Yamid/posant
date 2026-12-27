# SPEC-0001 — Alta de usuarios/sucursales (`ADMIN`) y panel privado `SUPERADMIN`

- **Estado**: IMPLEMENTED
- **Fecha**: 2026-12-27
- **Supersedes**: ninguna
- **Superseded by**: —
- **Fuente de verdad vigente**: `MANIFEST.md` (esta spec documenta intención, decisión e historial; si difieren, gana `MANIFEST.md`)

## Contexto y problema

Hoy la única forma de crear `Tenant`, `Branch` y `User` es ejecutar `prisma/seed.js` o escribir directamente en MariaDB. No existe formulario ni endpoint de alta: `PATCH /api/settings` solo edita el `Tenant` y la `Branch` activos.

Además, `Role` solo contempla `ADMIN` y `WORKER`. Todo `ADMIN` está confinado a su `tenantId` por `BaseRepository` y `tenant-guard.js`, por lo que **no puede** crear otros tenants sin romper el aislamiento lógico. Se necesita:

1. Que `ADMIN` pueda crear **usuarios y sucursales de su propio tenant** desde un formulario.
2. Una identidad de **plataforma (`SUPERADMIN`)**, sin tenant, con una URL privada para crear nuevos tenants sin tener que entrar bajo ninguno.

## Alcance

**In scope**
- `Role.SUPERADMIN` sin `tenantId` ni `branchId`; login sin `tenantSlug` exclusivo para ese rol.
- Ruta privada `/platform` no enlazada en la navegación, protegida por `requireSuperAdmin()` (y `PLATFORM_PANEL_SECRET` opcional como segunda capa).
- `POST /api/platform/tenants`: creación atómica de `Tenant` + `Branch` inicial + `User ADMIN` inicial con bcrypt, auditada con `createdById`.
- `entityConfig` y CRUDs de `users` y `branches` para `ADMIN` de tenant, con `GenericDataTable` + `GenericFormModal`.
- Validaciones: contraseña hasheada bcrypt coste 10, `defaultBranchId` del mismo tenant, `role` limitado a `ADMIN|WORKER` en alta por `ADMIN`, `tenantId` jamás editable desde el cliente, imposibilidad de desactivar al último `ADMIN` activo.
- Actualización de `MANIFEST.md` antes del código y pruebas unitarias/de integración.

**Out of scope**
- Impersonación de tenants por SUPERADMIN (se cierra sesión y se entra con el `slug` nuevo).
- Registro público/self-signup de empresas.
- Gestión de suscripciones, facturación o invitaciones por correo.
- Cola offline de ventas (permanece como mejora futura según `MANIFEST.md` §5).

## Decisión de arquitectura y alternativas descartadas

| Decisión | Justificación |
|---|---|
| **`Role.SUPERADMIN` con `User.tenantId = null`**, plano de plataforma separado | Crear un `Tenant` es la única escritura que no puede llevar `tenantId` en `where`; requiere una guardia de plataforma explícita (`requireSuperAdmin()`) sin ensuciar el scope de los repositorios de negocio |
| **URL privada `/platform` + guardia de rol** | La discreción de la URL no es seguridad: el acceso real lo da `requireSuperAdmin()` + contraseña fuerte (+ `PLATFORM_PANEL_SECRET` opcional) |
| **Login sin `tenantSlug` solo para SUPERADMIN** | El superadmin no pertenece a ninguna empresa; si se le exigiera `slug` habría que inventar un tenant ficticio |

Alternativas descartadas:
- **Dar permiso a `ADMIN` para crear tenants**: rompe `MANIFEST.md` §2 y permite escalada horizontal entre empresas.
- **Tenant ficticio `platform` con un `ADMIN`**: mezcla planos y obliga a crear excepciones en `tenant-guard.js` para casi todo.
- **Solo script/seed**: no cumple el requisito de panel privado.

## Impacto en `MANIFEST.md`

Aplicado **antes** de escribir código, en las secciones:
- **§2**: jerarquía + plano plataforma, `Role.SUPERADMIN`, `User.tenantId Int?`, `Tenant.createdById Int?`, regla de escritura sin scope exclusiva de `requireSuperAdmin()`.
- **§3**: `entityConfig` de `users` y `branches`; endpoints `/api/users`, `/api/branches`, `/api/platform/tenants`; login sin slug.
- **§4**: RBAC ampliado (`users:*`, `branches:*` para `ADMIN` de su tenant; `platform:manage` para `SUPERADMIN`; prohibición explícita de escalada).
- **§5**: pantallas `Usuarios`/`Sucursales` y ruta privada `/platform`.
- **§6**: checklist ampliado con verificación de no escalada y aislamiento del plano plataforma.

## Diseño de implementación

### Datos (`prisma/schema.prisma`)
- `enum Role { ADMIN WORKER SUPERADMIN }`.
- `User.tenantId Int?` (nullable solo para SUPERADMIN; MySQL permite múltiples `NULL` en `@@unique([tenantId, email])`).
- `Tenant.createdById Int?` + relación opcional a `User` para auditoría.
- Migración `superadmin_and_user_management`.

### Auth y contexto
- `src/lib/auth.js`: si `tenantSlug` está vacío, buscar únicamente `SUPERADMIN` activo por `email`/`username` + `bcrypt.compare`; si hay `slug`, excluir `SUPERADMIN` y mantener el flujo actual. Token/session incluyen `role`, `tenantId` (null para SUPERADMIN), `branchId`, `platformSecretVerified`.
- `src/core/tenancy/context.js`: `getContext()` devuelve contexto de plataforma cuando `role === 'SUPERADMIN'` **sin** llamar a `enterTenantScope()`; nuevo `requireSuperAdmin()` (`401` sin sesión, `403` si rol distinto).
- `src/config/permissions.js`: `users:read|create|update`, `branches:read|create|update` -> `['ADMIN']`; `platform:manage` -> `['SUPERADMIN']`; `MORE_ITEMS` incluye `Usuarios` y `Sucursales` (filtrados por permiso; nunca `/platform`).

### Backend
- **Tenant-scoped (`ADMIN`)**: `/api/users` y `/api/branches` (+ `[id]`) construidos con `createCrudHandlers(entityConfig, overrides)` sobre `BaseRepository`:
  - Respuesta de `User` **sin campo `password`** (`select` explícito).
  - Alta: `bcrypt.hash(password, 10)`, `role` restringido a `ADMIN|WORKER`, `defaultBranchId` validado contra `Branch` del mismo `tenantId`, `tenantId` inyectado por `BaseRepository`.
  - Edición: no permite escalar a `SUPERADMIN`, no permite cambiar `tenantId`; si se desactiva/degrada al último `ADMIN` activo -> `409`.
  - `Branch`: sin borrado físico (si hay `Sale`/`User` asociados -> `409`); `isActive` para baja lógica.
- **Plataforma (`SUPERADMIN`)**: `/api/platform/tenants`:
  - `GET`: listado de tenants (`id, slug, name, type, createdAt, createdById`) + conteo de usuarios/sucursales.
  - `POST`: Zod (`slug`, `name`, `type`, `nit?`, `themeMode?`, `primaryColor?`, `stockZeroPolicy?`, `capabilities?`, `adminEmail`, `adminUsername`, `adminPassword`, `branchName?`) + `requireSuperAdmin()` + verificación opcional de `PLATFORM_PANEL_SECRET` -> `prisma.$transaction`: `Tenant` -> `Branch` -> `User ADMIN` bcrypt -> `201 { tenant, branch, admin }`. Sin `enterTenantScope` (no existe `tenantId` previo).

### Frontend
- `src/app/(app)/users/page.js` y `src/app/(app)/branches/page.js` vía `EntityPage` con `optionSets.defaultBranchId = 'dynamic'` para usuarios.
- `src/app/platform/page.js` + `src/ui/platform/PlatformScreen.js`: ruta privada, `noindex`, sin enlace en `AppShell`; si no hay sesión o no es `SUPERADMIN`, muestra acceso restringido (o redirige a `/login`); formulario de nuevo tenant + listado; cierre de sesión.

### Seed
- `prisma/seed.js`: crear/actualizar un `SUPERADMIN` (`tenantId: null`) con credenciales desde `SUPERADMIN_EMAIL` / `SUPERADMIN_USERNAME` / `SUPERADMIN_PASSWORD` (defaults de demo documentados en `.env.example`), sin `defaultBranchId`. Los tenants demo siguen intactos.

## Criterios de aceptación

1. `SUPERADMIN` inicia sesión **sin `tenantSlug`** y accede a `/platform`; `ADMIN`/`WORKER` que intenten entrar sin slug son rechazados; `SUPERADMIN` con slug tampoco puede entrar por la vía tenant.
2. `POST /api/platform/tenants` crea en una sola transacción 1 `Tenant` + 1 `Branch` + 1 `User ADMIN` con contraseña bcrypt; un fallo parcial hace rollback total y devuelve `409/500` sin registros huérfanos.
3. `POST /api/platform/tenants` con sesión `ADMIN` o `WORKER` -> `403`; sin sesión -> `401`.
4. `ADMIN` de `hierba-mala` crea usuario y sucursal -> ambos quedan con `tenantId` propio; enviar `tenantId` ajeno, `role: 'SUPERADMIN'` o `defaultBranchId` de otro tenant -> `400/403`; la respuesta nunca incluye `password`.
5. El usuario creado entra con el `slug` de su tenant; un `WORKER` creado sigue sin totales, descuentos ni anulación; no se puede desactivar al último `ADMIN` activo (`409`).
6. `tenant-guard.js` sigue bloqueando accesos cruzados entre tenants; los flujos existentes (ventas, inventario, precios, void, caja, reportes) no se modifican.

## Verificación

`npm run lint`, `npm run build`, `npm test` (incluye nuevos asertos RBAC de `SUPERADMIN`), `npm run test:integration` y `npm run test:smoke` con servidor activo, más comprobación en vivo del panel y del formulario.

## Historial

| Fecha | Cambio | Estado |
|---|---|---|
| 2026-12-27 | Spec inicial aprobada tras decisión del plano plataforma y rol SUPERADMIN | APPROVED |
| 2026-12-27 | Implementación completa: migración, seed, auth/contexto, CRUDs, `/platform`, tests 11/11 + integración 13/13 + smoke 6/6 | IMPLEMENTED |
