# SPEC-0014 — «Verificar transferencias» desde el correo (IMAP por tenant)

- **Estado**: IMPLEMENTED
- **Fecha**: 2026-12-30
- **Supersedes**: —
- **Superseded by**: —
- **Fuente de verdad vigente**: `MANIFEST.md`

## Contexto y problema

En `/sales` el usuario necesita validar rápidamente las últimas transferencias recibidas sin salir de la app. Hoy no existe lectura de correo ni botón de verificación. El usuario aportó un example con `imapflow` para Bancolombia y quiere adaptarlo y mejorarlo, con credenciales editables en Configuración del tenant (mismo patrón cifrado que Cloudinary).

## Decisiones confirmadas con el usuario

- **Permiso**: `ADMIN` y `WORKER` (`sales:read`) pueden abrir «Verificar transferencias» y consultar `GET /api/transfers/recent`; solo `ADMIN` (`settings:update`) configura IMAP.
- **Origen**: `Bancolombia`, `Nequi` o `Super` se muestran **solo si se detectan** por remitente/cuerpo; si no se detecta, se omite la etiqueta (no se inventa).
- **Credenciales**: `imapUser` y `imapPassword` se guardan **cifradas por tenant** en BD (`encryptSecret`), nunca en código, `.env` ni respuestas de API; `GET /api/settings` solo devuelve `imapConfigured: boolean`. Se configuran desde `/settings`, con «Probar conexión» y «Quitar credenciales».

## Diseño técnico

- **Esquema / migración**: `Tenant.imapUser`, `Tenant.imapPassword` (cifrado), `imapHost` (`imap.gmail.com`), `imapPort` (993), `imapMailbox` (`INBOX`), `imapSender` (remitente Bancolombia por defecto), `imapLastUid` (opcional, para búsquedas incrementales si se requiere).
- **Infraestructura** (`src/infrastructure/email/transfer-reader.js`): `ImapFlow` con `lock.release()`/`logout()` en `finally`, límite de mensajes escaneados y timeout; búsqueda reciente por `since` en orden descendente por `uid`, filtrando por asunto/cuerpo `Transferencia` o `Recibo`. `imapSender` (remitente Bancolombia por defecto) se usa como **pista de prioridad/origen**, no como filtro excluyente, para poder detectar también transferencias de Nequi o Super; soporta MIME multiparte HTML y texto plano, quoted-printable/base64 y normalización de entidades y espacios.
- **Aplicación** (`src/application/transfers/transfer-service.js` + `src/core/transfers/transfer-parser.js`): `parseTransferEmail` y `extractRecentTransfers` extraen hasta **5** transferencias válidas: quién transfirió, monto (`$ 1.234.567` / `$123,456.00`), fecha y hora (`DD/MM/YYYY a las HH:mm`, respaldo `envelope.date`), etiqueta de origen best-effort y `uid` para deduplicar. Lista de palabras de sistema a descartar en el nombre.
- **Rutas**: `GET /api/transfers/recent` (`guard('sales:read')`); `POST /api/settings/test-imap` (`guard('settings:update')`) comprueba conexión/autenticación y devuelve `{ ok }` sin exponer secretos.
- **UI**: `src/ui/settings/SettingsScreen.js` añade sección «Correo de transferencias (IMAP)»; `src/ui/sales/SalesScreen.js` añade botón superior «Verificar transferencias» que abre modal con hasta 5 filas (nombre, valor, fecha y hora, origen si se detecta), estados de carga/error y enlace a Configuración si faltan credenciales.

## Criterios de aceptación

- Configurar usuario/contraseña de aplicación en `/settings` guarda cifrado y «Probar conexión» responde `ok: true`; `GET /api/settings` no expone la contraseña.
- «Verificar transferencias» devuelve hasta 5 transferencias reales del correo (Bancolombia) con nombre, valor, fecha/hora y origen detectado cuando aplique; sin credenciales muestra mensaje claro y enlace a Configuración.
- `npm run lint`, `npm run build`, `npm test`, `npm run test:integration`, `npm run test:smoke` en verde.

## Historial

- 2026-12-30: APPROVED. Usuario solicita botón en Ventas del día para verificar transferencias desde el correo, con IMAP configurable por tenant y parser mejorado sobre su ejemplo de Bancolombia.
- 2026-12-30: IMPLEMENTED. Validado con correo real de Bancolombia (`recibiste un pago de … por $22,000.00 … el 30/12/2026 a las 00:13`, remitente `ayn.notificacionesbancolombia.com`), entidades HTML y hora 24h; `Probar conexión` y modal con 5 transferencias verificados en navegador; lint, build, 31 unitarias, 30 integración y 6 smoke en verde.
