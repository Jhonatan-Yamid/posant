# POSANT — Historial de specs y cambios

> `MANIFEST.md` es la única fuente de verdad del estado vigente. Este archivo es el índice cronológico; las specs se conservan con su estado y no se borran.

| Fecha | ID | Título | Estado | Secciones de `MANIFEST.md` afectadas |
|---|---|---|---|---|
| 2026-12-27 | [SPEC-0001](specs/SPEC-0001-usuarios-y-panel-superadmin.md) | Alta de usuarios/sucursales (`ADMIN`) y panel privado `SUPERADMIN` | IMPLEMENTED | §2, §3, §4, §5, §6 |
| 2026-12-27 | [SPEC-0002](specs/SPEC-0002-categorias-y-venta-rapida.md) | Categorías normalizadas (`Category`) y venta rápida sin modal | IMPLEMENTED | §2, §3, §4, §5, §6 |
| 2026-12-27 | [SPEC-0003](specs/SPEC-0003-acordeon-catalogo-cantidad-directa-y-mixto.md) | Acordeón de catálogo, cantidad directa, desplegables sin recorte y pedido Mixto | IMPLEMENTED | §2, §4, §5, §6 |
| 2026-12-27 | [SPEC-0004](specs/SPEC-0004-comanda-por-unidad-y-chips-de-categoria.md) | Comanda por unidad, chips solo de categorías con ítems agregados, `− [N] +` por producto y acordeón solo de ítems agregados | IMPLEMENTED | §5, §6 |
| 2026-12-28 | [SPEC-0005](specs/SPEC-0005-contraste-de-acento-y-foco-de-pill.md) | `--accent-ink` adaptativo por contraste WCAG y foco redondeado en `.pill` | IMPLEMENTED | §5, §6 |
| 2026-12-28 | [SPEC-0006](specs/SPEC-0006-caja-integrada-en-ventas-y-reportes-diarios.md) | Apertura de caja a pantalla completa en Ventas, cierre automático 05:00, eliminación de «Caja» y reportes diarios completos | IMPLEMENTED | §1, §2, §3, §4, §5, §6 |
| 2026-12-29 | [SPEC-0007](specs/SPEC-0007-zona-horaria-negocio-e-independencia-utc.md) | Zona horaria de negocio explícita `APP_TIMEZONE` (independiente de UTC en Vercel) y día operativo 05:00–05:00 consistente en Ventas | IMPLEMENTED | §1, §3, §4, §5, §6 |
| 2026-12-29 | [SPEC-0008](specs/SPEC-0008-modal-unica-cobro-mesa-inteligente-y-pills-ventas.md) | Modal única de cobro/consulta, resumen agrupado por categorías, mesa inteligente (En mesa vacío, Para llevar con prefijo libre impreso), descuento al cobrar, pago mixto con puntos y autocompletado, y 3 pills en Ventas | IMPLEMENTED | §4, §5, §6 |
| 2026-12-29 | [SPEC-0009](specs/SPEC-0009-comprobantes-cloudinary-copiar-cuenta-juegos-y-nav.md) | Comprobantes de proveedores en Cloudinary por tenant, copiar cuenta solo dígitos, fix de Juegos de mesa y BottomNav `Ventas del día · (+) · Más` | IMPLEMENTED | §1, §2, §3, §5, §6 |
| 2026-12-29 | [SPEC-0010](specs/SPEC-0010-inventario-por-categorias-origen-proveedor-y-kardex.md) | Inventario por categorías, origen ligado a proveedores, unidades de medida, compuestos sin stock propio, carga masiva en una petición y log de kardex | IMPLEMENTED | §2, §3, §4, §5, §6 |
| 2026-12-30 | [SPEC-0011](specs/SPEC-0011-inventario-ligero-y-edad-relativa.md) | Reducción del peso visual de existencias: sin tarjeta por ítem, edad relativa a la izquierda, nombre a la derecha, unidad y campo en renglones siguientes | IMPLEMENTED | §5, §6 |
| 2026-12-30 | [SPEC-0012](specs/SPEC-0012-kardex-agrupado-y-filtros.md) | Kardex con actualizaciones masivas colapsadas en un renglón con título agrupador y filtros superiores por fecha, tipo y producto/ingrediente | IMPLEMENTED | §5, §6 |
| 2026-12-30 | [SPEC-0013](specs/SPEC-0013-notificaciones-push-y-alertas-programadas.md) | Módulo real de notificaciones push (Web Push, CRUD de alertas, envío inmediato, programación y repetición semanal por cron) | IMPLEMENTED | §5, §6 |
| 2026-12-30 | [SPEC-0014](specs/SPEC-0014-verificacion-de-transferencias-por-imap.md) | «Verificar transferencias» desde el correo por IMAP por tenant, cifrado en Configuración y modal en Ventas del día | IMPLEMENTED | §5, §6 |
| 2026-12-30 | [SPEC-0015](specs/SPEC-0015-ajustes-visuales-y-rendimiento.md) | Header limpio y compacto, bloqueo de caja solo en `/pos`, búsqueda de ingredientes en servidor, IMAP más rápido y correcciones de alineación | IMPLEMENTED | §5, §6 |
| 2026-12-30 | [SPEC-0016](specs/SPEC-0016-listado-por-categorias-productos-ingredientes.md) | Listado seccionado por categorías (acordeón colapsable, búsqueda autoexpandible y carga completa `limit=200`) en Productos e Ingredientes vía `groupBy` declarativo | IMPLEMENTED | §3, §5, §6 |
| 2026-12-31 | [SPEC-0017](specs/SPEC-0017-valor-domicilio-informativo.md) | Valor de domicilio informativo en DELIVERY (visible en POS/modal/ticket/WhatsApp, sin afectar total ni cobro) | IMPLEMENTED | §2, §5, §6 |
| 2026-12-31 | [SPEC-0018](specs/SPEC-0018-seguridad-sesion-y-baja-usuarios.md) | Baja lógica de usuarios y revalidación de sesión activa contra BD (invalida cookies vigentes) | IMPLEMENTED | §2, §3, §4, §5, §6 |
| 2026-12-31 | [SPEC-0019](specs/SPEC-0019-error-visible-en-pos.md) | Error de guardado en POS visible (sticky + scrollIntoView + alerta) | IMPLEMENTED | §5, §6 |
| 2026-12-31 | [SPEC-0020](specs/SPEC-0020-receta-abierta-en-productos.md) | Receta/preparación abierta en productos y vista modal desde el listado | IMPLEMENTED | §2, §3, §5, §6 |
| 2026-12-31 | [SPEC-0021](specs/SPEC-0021-orden-inventario-por-usuario.md) | Orden personal de inventario guardado por usuario (categorías e ítems, ▲/▼, restablecer) | IMPLEMENTED | §2, §4, §5, §6 |
| 2026-12-31 | [SPEC-0022](specs/SPEC-0022-consumo-personal-y-nomina.md) | Consumo personal «Para mí» con descuento configurable, productos exentos, deuda/facturas y liquidación de nómina | IMPLEMENTED | §2, §4, §5, §6 |
| 2027-01-02 | [SPEC-0023](specs/SPEC-0023-stock-directo-explicito.md) | `Product.hasDirectStock` explícito (sin receta, solo descuenta stock si está marcado; productos de control interno no consumen inventario) y fix del 403 al crear venta en POS con `unitPrice` del catálogo | IMPLEMENTED | §2, §3, §4, §5, §6 |
| 2027-01-02 | [SPEC-0024](specs/SPEC-0024-exencion-descuento-personal-en-productos.md) | Casilla «Exento de descuento de personal» y columna en Productos (completa SPEC-0022 en la UI) | IMPLEMENTED | §3, §5, §6 |
| 2027-01-02 | [SPEC-0025](specs/SPEC-0025-categoria-inventario-solo-stock-directo.md) | Categoría de inventario y campos de stock propio solo cuando el producto tiene `hasDirectStock` | IMPLEMENTED | §3, §4, §5, §6 |
| 2027-01-02 | [SPEC-0026](specs/SPEC-0026-precio-rappi-calculado.md) | Precio Rappi calculado (`Tenant.rappiMarginPercent`, 35% por defecto) y nunca editable desde la app | IMPLEMENTED | §2, §3, §4, §5, §6 |
| 2027-01-02 | [SPEC-0027](specs/SPEC-0027-borrador-precios-lista-y-editor-masivo.md) | Borrador de precios en lista vertical descendente, modal por lote y editor masivo por categorías en 3 columnas | IMPLEMENTED | §4, §5, §6 |
