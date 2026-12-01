---
version: 1
slug: "catalogo-index-html"
primary_target: "catalogo/index.html"
related_targets: []
---

# Surface Brief: catalogo/index.html

- **Route:** `/catalogo` (`catalogo/index.html`)
- **Mode:** Operate
- **Audience & Job:** Hurlingham neighbors browsing live prices, filtering categories, selecting gram weights (`100 g`–`1 kg`) or unit quantities, and building a WhatsApp pickup/delivery order on mobile or desktop.
- **Constraints:** Preserve DESIGN.md ("The Neighborhood Counter"), match the `#141210` + `#F8F5EE` visual continuity and `Bricolage Grotesque` / `Hanken Grotesk` typography from `/`, support responsive mobile & desktop layouts, provide offline-capable PWA behavior, keep admin links out of the storefront header, and enforce **Despensa Quique** naming everywhere (no "Almacén").

## Direction contract

THESIS: Centered single-column price-ledger catalog (`max-w-4xl`) pairing a `#141210` dark brand header (with zero admin/login links in the header) and sticky search/category filter bar above crisp white grouped hairline price-list sheets for instant scanning on mobile and desktop.

OWN-WORLD: `#141210` sticky brand header with `#F6F2EA` framed logo plaque, `Despensa Quique` display title, `Catálogo`/`Ofertas y Combos` tabs, and `#117A3E` WhatsApp button; `#F8F5EE` canvas with white `rounded-2xl` `border-line` grouped ledger sheets, `#F4EFE6` sheet headers, `#24201D` active pills, `#785B3A` accessible tan accents, `Bricolage Grotesque` + `Hanken Grotesk`, and uniform inline SVGs.

STORY: Neighbors open `/catalogo` (or launch the installed PWA offline), scan live Despensa Quique prices grouped in clean sheets, filter by search/category/stock in one tap, select exact gram weights or unit quantities, and send a structured WhatsApp order via the floating `#cart-bar`.

FIRST VIEWPORT: Sticky `#141210` header (no `/admin` link) above centered `Catálogo` heading + optional PWA `Instalar app` button, sticky search + `Ocultar agotados` + horizontal category pills (`Todas`, `Ofertas`, categories with `tabular-nums` counts), and grouped white hairline price rows visible immediately at both `1440x900` and `390x844`.

FORM: `catalogo-ledger-bar` (index 6, dealt lead), seed:163aecec4824aa0d.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
