# Fase 1 + Fase 2: Canales Tienda/Eventos, Corrección Admin y UX
Branch: main (working tree sin commits para preservar cambios previos del usuario)
Test runner: `node --test tests/storefront-logic.test.js` && `npm.cmd run build`

## Specs
- **S1**: "Mirando el proyecto como esta que mejoras aplicarias para que sea mas facil de entender, busca web similares. Para el admistrador que le podemos aporrtar?"
- **S2**: "La web en un principio estubo pensada para un tipo de cliente, es cliente es para un salon de fiesta (/catalogos) para que puedan solicitar solamente algunos productos que van a tener un producto especial por consecion." -> Canal dedicado `/eventos` (no enlazado en portada pública `/`) que muestra únicamente productos con `apto_consignacion = true` usando `precio_consignacion` cuando > 0 o `precio` base, con checkout para Salón / Organizador y Fecha del evento.
- **S3**: "Despues se agrego el cliente general de la tienda (/ofertas) pero queremos que puedan ver todos nuestro poductos con la salvedad de que no se dan por consecion" + "venta directa de mostrador / barrio (no se entrega a consignación). -> no hace falta esta aclaracion explicita para los clientes" -> Portada `/`, `/catalogo` y `/ofertas` muestran todos los productos activos de tienda (`visible_tienda !== false`, default `true`) sin leyenda explícita de consignación.
- **S4**: "2 Aca lo dejo a tu criterio para que sea lo mas claro posible" -> Mantener `/catalogo` para público general (preservando QR existente), separar `/eventos` para salones con `precio_consignacion` opcional, unificar carrito persistente (`localStorage`) entre `/ofertas` y `/catalogo`, selector de gramos para productos `/kg`, entrega explícita Retiro/Envío y horarios reales en portada/header.
- **S5**: Migración SQL en `docs/migracion_canales_pedidos_consignaciones.sql` para `productos`, `productos_admin`, `configuracion`, `pedidos` y `consignaciones` con compatibilidad hacia atrás en servicios JS si la migración aún no se ejecutó en Supabase.
- **S6**: Correcciones en `/admin`: alinear IDs en `admin-auth.js` + `admin/index.html`, corregir `beforeprint` en `admin-poster.js`, agregar `escapeHtml` en tablas del admin, columna `unidad` + datos de salón en exportaciones, y controles de `visible_tienda`, `apto_consignacion` y `precio_consignacion` en tabla y modal de productos.
- **S7**: "perfecto comenza con la fase 1 + 2" -> Ejecutar Fase 1 y Fase 2 manteniendo intactos los archivos previos del usuario en el working tree.
- **S8**: "continua con la fase 3" -> Implementar Fase 3 en `/admin`: control manual de estado/aviso de tienda, costos/márgenes privados, ajuste masivo % e importación Excel/ODS/CSV, compartir oferta para redes, bandeja `🧾 Pedidos` y módulo `🎉 Consignaciones` para salones, respetando paleta de marca y sin tarjetas anidadas.

## Tasks
- [x] **T1** (`S5`, inline): Crear `docs/migracion_canales_pedidos_consignaciones.sql` y actualizar `src/services/products.service.js`, `src/services/orders.service.js`, `src/services/index.js`.
- [x] **T2** (`S6`, inline): Corregir bugs de `admin-auth.js`, `admin-poster.js`, `escapeHtml`, exportación y agregar controles Tienda/Salones en `admin/index.html`, `admin-products.js`, `admin-categories.js`, `admin-offers.js`.
- [x] **T3** (`S3`, `S4`, inline): Conectar navegación `/`, `/catalogo`, `/ofertas`, horarios reales (`hours.js`), marca y optimización en `index.html`, `src/landing.js`, `header.js`, `footer.js`, `catalogo/index.html`, `menu.json`, `phone.js`.
- [x] **T4** (`S3`, `S4`, inline): Refactorizar `cart.state.js` (persistencia, aislamiento por canal, peso `kg`/gramos, `archiveOrder`/`restoreLastOrder`), `whatsapp.service.js`, `cart-drawer.js`, `catalog.js`, `ofertas.js`.
- [x] **T5** (`S2`, inline): Crear portal `/eventos` (`eventos/index.html`, `src/eventos.js`), actualizar `vite.config.js` y `vercel.json`, y verificar con `node --test` + `npm.cmd run build`.
- [x] **T6** (`S8`, inline): Actualizar SQL de `configuracion`, crear `src/utils/pricing.js`, `products-admin.service.js`, `consignments.service.js`, ampliar `orders.service.js` y pasar tests unitarios RED→GREEN en `tests/admin-phase3.test.js`.
- [x] **T7** (`S8`, inline): Agregar modo manual (`store_status_mode`) y aviso (`store_notice`) en `settings.service.js`, `hours.js`, `admin-settings.js`, `header.js`, `landing.js`.
- [x] **T8** (`S8`, inline): Mejorar pestaña Productos (filtros rápidos, tarjetas móvil, costos/márgenes, ajuste masivo %, importación Excel/ODS/CSV) y difusión en `admin-offers.js` (limpiando `purple-*`).
- [x] **T9** (`S8`, inline): Crear `admin-orders.js` y `admin-consignments.js`, integrar las 6 pestañas en `admin/index.html` y `src/admin.js`, y validar `tests` + `npm.cmd run build` + reglas de diseño.

## Log
- **L1 (2026-11-26)**: Solicitudes originales del usuario:
  - "Mirando el proyecto como esta que mejoras aplicarias para que sea mas facil de entender, busca web similares. Para el admistrador que le podemos aporrtar?"
  - "Alguna consideracion. La web en un principio estubo pensada para un tipo de cliente, es cliente es para un salon de fiesta (/catalogos) para que puedan solicitar solamente algunos productos que van a tener un producto especial por consecion. Despues se agrego el cliente general de la tienda (/ofertas) pero queremos que puedan ver todos nuestro poductos con la salvedad de que no se dan por consecion"
  - "venta directa de mostrador / barrio (no se entrega a consignación). -> no hace falta esta aclaracion explicita para los clientes" / "2 Aca lo dejo a tu criterio para que sea lo mas claro posible"
  - "perfecto comenza con la fase 1 + 2"
- **Verificación (2026-11-26)**:
  - `node --test tests/storefront-logic.test.js tests/admin-phase3.test.js`: 8/8 tests pasando.
  - `npm.cmd run build`: exit code 0, 91 módulos transformados, `dist/` emitido con todas las páginas (`index.html`, `catalogo/index.html`, `ofertas/index.html`, `eventos/index.html`, `precios/index.html`, `admin/index.html`, `ig/index.html`).
  - Riesgo: `Risk: item 1 (migración SQL en Supabase requerida en docs/migracion_canales_pedidos_consignaciones.sql para persistir columnas de canal, productos_admin, configuracion, pedidos y consignaciones; con fallback retrocompatible en localStorage)`.
- **Nota Engram**: Espejo Engram pendiente (herramientas MCP de Engram no disponibles en esta sesión).
