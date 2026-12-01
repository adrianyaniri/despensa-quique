---
version: 1
slug: "ofertas-index-html"
primary_target: "ofertas/index.html"
related_targets: []
---

# Surface Brief: /ofertas (ofertas/index.html + src/ofertas.js)

## Direction contract
- THESIS: Mostrador digital de ofertas y combos de Despensa Quique: cada promoción funciona como un talón de precio bipartito sobre mostrador cálido (`#F8F5EE`) bajo el encabezado oscuro permanente de la marca (`#141210`), sin enlaces administrativos y con continuidad directa hacia `/catalogo`.
- OWN-WORLD: Un cliente habitual de Hurlingham revisa desde el celular o la compu las promociones vigentes de Despensa Quique antes de encargar por WhatsApp, identificando de un golpe de vista la composición del combo, la vigencia/stock, el descuento real (`-X% OFF` y `Ahorrás $...`) y sumando combos al mismo carrito compartido que `/catalogo`.
- STORY: Al entrar a `/ofertas`, el encabezado `#141210` confirma marca, estado de atención en vivo y pestaña activa (`Ofertas y Combos`), seguido de la barra de título (`Ofertas y Combos`, contador `tabular-nums` y acceso directo a `/catalogo`) y la pila de talones de mostrador con precio y acción a la derecha.
- FIRST VIEWPORT: En `1440x900` y `390x844`, el header `#141210`, el título `<h1>Ofertas y Combos</h1>`, el enlace `Ver Catálogo Completo` y los primeros talones completos de oferta (título, descripción, precio oferta/regular, ahorro y CTA `Agregar al pedido`) quedan inmediatamente legibles sin banners promocionales redundantes ni hero decorativo que empuje las ofertas fuera del primer pliegue.
- FORM: `ofertas-counter-tickets` (index 4, dealt lead), `seed:4d414ff2e7647f1d` — tarjetas bipartitas sobre contenedor `max-w-4xl` con cuerpo izquierdo blanco (`#FFFFFF`) para detalle, chips de stock/vigencia y botón de compartir (`min-h-11`), y talón derecho `#F4EFE6` (`bg-surface-warm` con borde hairline `#E8E1D5`) reservado al badge `-X% OFF`/`COMBO`, precios `tabular-nums`, ahorro en `#065F46` y control de agregado/stepper (`size-11`). En mobile apilan verticalmente cuerpo arriba y talón abajo.
- FINISH: Tipografía `Bricolage Grotesque` + `Hanken Grotesk`, ceros `text-base`, cero `"Almacén"` en marca/subtítulos, cero emojis Unicode (SVG uniformes `1.85–2px`), metas PWA completos (`theme-color: #141210`), `#offline-banner` sincronizado, esqueletos animados de dos cuerpos sin spinner y contraste >= 4.5:1 en toda superficie.
