# SPEC-0013 — Módulo real de notificaciones push y alertas programadas

- **Estado**: IMPLEMENTED
- **Fecha**: 2026-12-30
- **Supersedes**: `MANIFEST.md` §5/§6 sobre «Alertas» como CRUD sin envío (`SPEC-0002`)
- **Superseded by**: —
- **Fuente de verdad vigente**: `MANIFEST.md`

## Contexto y problema

`Alert` y `Subscription` ya existen en el esquema, pero `/alerts` solo gestiona registros: no envía notificaciones, `public/sw.js` no maneja eventos `push` y no hay opt-in ni programación real. El usuario quiere un módulo de notificaciones push para dispositivos que instalaron la app y aceptaron recibirlas, con CRUD de alertas (título, descripción, fecha-hora, repetición semanal) y un botón «Enviar ahora».

## Decisiones confirmadas con el usuario

- **Permisos**: `ADMIN` crea/edita/elimina y envía alertas (`settings:update`, `settings:read` para listar); `WORKER` puede activar notificaciones en su dispositivo y recibirlas.
- **Repetición semanal**: tras enviarse, la siguiente ocurrencia se programa **+7 días conservando día de la semana y hora en `APP_TIMEZONE`** (`repeatWeekly`; `repeatDay` queda sin uso).
- **Frecuencia del cron**: **cada hora** (`0 * * * *`, `America/Bogota`), protegido por `CRON_SECRET`, con `lastSentAt` para evitar duplicados.

## Diseño técnico

- **VAPID de aplicación (una sola vez)**: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` en `.env`/`.env.example` y Vercel. La clave pública se expone por `GET /api/push/vapid-public-key`. `src/infrastructure/push/web-push-sender.js` encapsula `web-push` (`setVapidDetails`, `sendNotification`, limpieza de `404`/`410`) y devuelve `{ sent, failed, removed }`.
- **Service worker** (`public/sw.js`): eventos `push` (`showNotification` con título, cuerpo, icono y `data.url`) y `notificationclick` (enfocar/abrir la app). `src/ui/pwa/PushOptIn.js` (montado en `AppShell`) solicita permiso tras un gesto explícito del usuario, se suscribe con `pushManager.subscribe`, hace `POST /api/push/subscribe` (guarda `tenantId`, `endpoint`, `keys` en `Subscription` con scope del tenant) y `DELETE /api/push/subscribe` al desuscribirse.
- **Esquema**: migración expand/contract en `Alert` añade `lastSentAt DateTime?` e `isActive Boolean @default(true)` (sin borrar campos existentes).
- **Aplicación** (`src/application/notifications/alert-service.js`): `sendAlertNow(ctx, id)` y `sendDueAlerts(now)` (sin lógica de negocio en handlers ni UI); filtra por `tenantId`, `isActive`, `alertTime <= ahora` y `lastSentAt < alertTime`, calcula siguiente ocurrencia semanal en `APP_TIMEZONE` con `addDays`/`zonedDateTimeToUtc`, y envía a todas las `Subscription` del tenant.
- **Rutas**: `POST /api/alerts/[id]/send` (`settings:update`), `POST /api/cron/send-alerts` (`CRON_SECRET`, reingresa a `runWithTenant` por alerta), `GET/POST/DELETE /api/push/subscribe` y `GET /api/push/vapid-public-key`, ambos con `guard('settings:read')`/`settings:update` según convenga (opt-in disponible para cualquier usuario autenticado del tenant). `vercel.json` añade el schedule `0 * * * *` y `scripts/send-due-alerts.mjs` permite ejecución local con `npm run alerts:send-due`.
- **UI** (`src/ui/alerts/AlertsScreen.js`, reemplaza `EntityPage` en `/alerts`): CRUD declarativo reutilizando `GenericFormModal`/`GenericDataTable` o formulario propio sobre `/api/alerts`, botón «Enviar ahora» por alerta, columna de próxima entrega/último envío y estado del dispositivo («Activar notificaciones» / «Notificaciones activas»).

## Criterios de aceptación

- Un dispositivo con la app instalada que acepta notificaciones recibe una alerta creada y enviada «ahora» con título y descripción; al tocarla abre la app.
- Alerta programada: el cron envía cuando `alertTime <= ahora` una sola vez por ocurrencia; si `repeatWeekly`, adelanta `alertTime` +7 días con la misma hora local en `APP_TIMEZONE`.
- Suscripciones caídas (`404`/`410`) se eliminan sin romper el envío a los demás; ningún secreto VAPID privado sale del servidor.
- `npm run lint`, `npm run build`, `npm test`, `npm run test:integration`, `npm run test:smoke` en verde.

## Historial

- 2026-12-30: APPROVED. Usuario solicita convertir «Alertas» en módulo real de push con CRUD, programación, repetición semanal y envío inmediato.
- 2026-12-30: IMPLEMENTED. Migración `20261230140000_push_alerts_scheduling`, VAPID + `web-push`, `sw.js`, `PushOptIn`, `AlertsScreen`, cron horario y `send-due-alerts.mjs`; verificación completa (`lint`, `build`, `npm test` 30/30, `test:integration` 30/30, `test:smoke` 6/6) y prueba en vivo de «Enviar ahora», suscripción alta/baja, cron protegido y repetición semanal (+7 días en `APP_TIMEZONE` sin duplicados).
