# SPEC-0009 — Comprobantes en Cloudinary por tenant, copiar cuenta, fix Juegos de mesa y BottomNav moderna

- **Estado**: IMPLEMENTED
- **Fecha**: 2026-12-29
- **Supersedes**: `MANIFEST.md` §5 (BottomNav de 3 pestañas Ventas/Inventario/Más) y la ausencia de adjuntos/copia en Proveedores
- **Superseded by**: —
- **Fuente de verdad vigente**: `MANIFEST.md` (esta spec documenta intención, decisión e historial; si difieren, gana `MANIFEST.md`)

## Contexto y problema

1. **Proveedores — comprobantes**: el usuario quiere adjuntar la imagen de la factura o el comprobante al registrar un movimiento (`INVOICE` o `PAYMENT`). `ProviderMovement.imageUrl` ya existía en el esquema, pero la columna era `VARCHAR(191)` y la pantalla `ProvidersScreen.js` ni permitía adjuntar ni mostraba la imagen.
2. **Proveedores — copiar cuenta**: en la lista de proveedores, junto al lápiz de editar, se requiere un botón tipo portapapeles que copie al portapapeles **únicamente los dígitos** del número de cuenta (sin letras ni espacios).
3. **Juegos de mesa**: al abrir la opción del menú falla toda la pantalla (`GET /api/games` → `500 INTERNAL_ERROR`). Causa confirmada en vivo: `Game` no tiene campo `createdAt` y `crud-factory.js` ordena por `{ createdAt: 'desc' }` por defecto (`Unknown argument 'createdAt'`).
4. **Navegación móvil**: se solicita una barra inferior estilo app moderna con el botón de ventas como «+» redondo central: **`Ventas del día` · `(+)` · `Más`**.

## Decisiones confirmadas con el usuario

- **Storage**: **Cloudinary**, con credenciales **editables por tenant** en `Configuración` (`/settings`, solo `ADMIN`). No se guardan secretos en código ni `.env` y **no se precargan** en el tenant demo: el usuario las ingresa desde la UI.
- **Privacidad**: URLs **públicas no adivinables**, en carpeta `posant/tenant-<tenantId>/providers`.
- **Menú móvil**: `Ventas del día` (`/sales`) a la izquierda, `+` redondo elevado (`/pos`) al centro, `Más` (`/more`) a la derecha. `Inventario` pasa a `MORE_ITEMS` para conservar el acceso de `ADMIN` y `WORKER`.
- **Copiar cuenta**: disponible para filas con al menos un dígito, en móvil y escritorio, sin bifurcaciones por entidad en la UI.

## Diseño técnico

### 1. `Tenant` + secretos + Cloudinary
- Migración Prisma nueva (expand, no destructiva): columnas `Tenant.cloudinaryCloudName`, `cloudinaryApiKey`, `cloudinaryApiSecret`, `cloudinaryFolder` (todas nullable) y `ProviderMovement.imageUrl` ampliada a `VARCHAR(500)` (solo URL, nunca base64).
- `src/core/security/secret-box.js`: `encryptSecret` / `decryptSecret` con AES-256-GCM usando derivación SHA-256 de `NEXTAUTH_SECRET`; formatos `v1:<iv>:<tag>:<cipher>`; sin dependencias nuevas. Si falta `NEXTAUTH_SECRET`, devuelve error explícito.
- `PATCH /api/settings`: acepta `cloudinaryCloudName`, `cloudinaryApiKey`, `cloudinaryApiSecret`, `cloudinaryFolder` y `clearCloudinary` (booleano). `cloudinaryApiSecret` vacío u omitido **conserva** el valor cifrado actual; `clearCloudinary: true` limpia las 4 columnas. Corrige además `branch.update` añadiendo `tenantId: ctx.tenantId` al `where`.
- `GET /api/settings`: **nunca** devuelve `cloudinaryApiSecret`; expone `cloudinaryCloudName`, `cloudinaryApiKey`, `cloudinaryFolder` y `cloudinaryConfigured: boolean`.
- `src/infrastructure/storage/cloudinary-uploader.js`: `uploadProviderReceipt({ tenant, tenantId, buffer/file })` construye firma SHA-1 del string de parámetros ordenados con el API secret concatenado (excluyendo `file`, `cloud_name`, `resource_type` y `api_key`, según la API de Cloudinary) y hace `POST` a `api.cloudinary.com/v1_1/<cloud>/image/upload` con `folder`, `public_id` aleatorio, `resource_type: 'image'` y `tags`. `destroyProviderReceipt({ tenant, tenantId, imageUrl })` deriva el `public_id` de la URL e invoca `/image/destroy` (errores de borrado no revierten el movimiento). Validación de URL de Cloudinary antes de guardar/borrar (`res.cloudinary.com/<cloud>/...`).
- `src/application/providers/provider-service.js`: `createMovement` acepta `image` como data URL `image/jpeg|png|webp` (tope 5 MB) o `imageUrl` válida de Cloudinary; si hay imagen y el tenant no está configurado → `400` con mensaje claro; si no hay imagen, guarda el movimiento igual. `getProviderDetail` devuelve `hasImage` en cada movimiento (sin inflar el payload con la URL) y `cloudinaryConfigured` del tenant. `deleteMovement` intenta `destroyProviderReceipt` tras borrar el registro.

### 2. UI de Proveedores y tabla declarativa
- `src/ui/providers/ProvidersScreen.js`: formulario de movimiento con selector `image/*` (cámara/galería), compresión en cliente en `canvas` (máx. 1280 px, JPEG 0.72), vista previa y botón «Quitar»; historial muestra botón «Ver comprobante» (icono `Paperclip`/`Image`) que abre la URL en una pestaña/lightbox; estados de carga y error claros.
- `src/core/providers/account-number.js`: `extractAccountDigits(value)` = `String(value ?? '').replace(/\D/g, '')`, helper puro testeable.
- `ENTITIES.providers.copyAction = { field: 'accountNumber', digitsOnly: true }`; `GenericDataTable` renderiza un botón `Clipboard` inmediatamente antes del lápiz de editar en móvil y escritorio, con `e.stopPropagation()` para no abrir el detalle del proveedor, `navigator.clipboard.writeText` + *fallback* `document.execCommand('copy')` en LAN/HTTP y aviso «Cuenta copiada» (o «Sin número de cuenta»). Sin `if (entity === 'providers')`.

### 3. Fix Juegos de mesa
- `ENTITIES.games.defaultOrder = { name: 'asc' }`.
- `crud-factory.js`: `orderBy: config.defaultOrder ?? { id: 'desc' }` (respaldo defensivo para cualquier modelo sin `createdAt`).
- `prisma/seed.js`: `createMany({ skipDuplicates: true })` para juegos (y categorías si aplica), evitando fallos al re-ejecutar seed.

### 4. BottomNav móvil
- `NAV_ITEMS` pasa a definir las 3 posiciones declarativas: `/sales` (`Ventas del día`, `Receipt`), `/pos` (`Ventas`, `Plus`, `center: true`) y `/more` (`Más`, `LayoutGrid`). `MORE_ITEMS` incorpora `Inventario` (`/inventory`, `Boxes`) y elimina el duplicado de `Ventas del día` (ya en la barra inferior, siempre visible para `ADMIN` y `WORKER`).
- `AppShell.js`: en móvil, grid de 3 columnas con el botón central redondo elevado (`-mt-7`, `w-16 h-16`, `rounded-full bg-accent text-accentink shadow-lg`, `Plus` size 28, `aria-label="Nueva venta"`), etiqueta corta bajo el icono, `pb-[max(env(safe-area-inset-bottom),0.5rem)]`; `main` con `pb-32 md:pb-8` para que el botón elevado no tape contenido. En escritorio, la entrada `/pos` se muestra con el icono `Plus` en un contenedor redondo de acento y texto «Ventas»; el resto del sidebar usa `ICONS` normal.

## Criterios de aceptación

- `GET /api/games` → `200` con los juegos ordenados por nombre; `POST`/`PATCH`/`DELETE`, duplicado `409` y `WORKER POST` → `403`.
- `PATCH /api/settings` guarda credenciales Cloudinary cifradas; `GET /api/settings` no contiene `cloudinaryApiSecret` y reporta `cloudinaryConfigured: true`; secreto se conserva al guardar otros ajustes y se limpia con `clearCloudinary`.
- `POST /api/providers/movements` sin Cloudinary configurado guarda el movimiento sin imagen; con imagen pero sin configuración devuelve `400`; con configuración válida sube a Cloudinary y guarda `secure_url`; `deleteMovement` limpia el asset.
- En `/providers`, el botón `Clipboard` copia solo dígitos (p. ej. `"Bancolombia 123-456 789" → "123456789"`).
- En móvil (360–430 px): barra `Ventas del día · (+) · Más`, `+` redondo central abre `/pos`, `Inventario` accesible desde `Más`, controles `>= 44px`, sin solapamiento de contenido.
- `npm run lint`, `npm run build`, `npm test`, `npm run test:integration`, `npm run test:smoke` en verde.

## Historial

- 2026-12-29: APPROVED. Diagnóstico de Juegos de mesa reproducido en vivo y decisiones de Cloudinary por tenant + BottomNav confirmadas por el usuario.
- 2026-12-29: IMPLEMENTED. Migración aplicada, UI de adjuntos/Configuración/copia y BottomNav verificadas en navegador; `lint`, `build`, unit `23/23`, integración `26/26` y smoke `6/6` en verde. Correcciones adicionales: `P2002 → 409` en CRUD genérico y timeout de transacciones de ventas para latencia de BD remota.
- 2026-12-29: Corrección de firma Cloudinary: se reemplaza HMAC-SHA1 por `SHA1(string_to_sign + apiSecret)` (excluyendo `file`, `cloud_name`, `resource_type`, `api_key`), que era la causa del error `Invalid Signature` al probar la conexión.
