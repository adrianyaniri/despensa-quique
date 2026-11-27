# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Neighbors and regular customers in Hurlingham (Buenos Aires) looking up daily prices, promos, or picada combos on their phones before ordering or walking in, plus the store owner managing stock, prices, offers, and WhatsApp templates from `/admin`.

## Product Purpose

**Despensa Quique** is a neighborhood fiambrería, quesería, and almacén operating since 2012 at Gibraltar 1051, Hurlingham. The web app turns the store's live inventory and combo offers into a fast mobile catalog where customers browse real prices, build an order, and send a structured WhatsApp message for pickup (or request delivery in notes).

## Positioning

Local counter authenticity paired with real-time catalog transparency: live prices, real combo savings, direct WhatsApp ordering without middleman commissions, and honest store hours and location in Hurlingham.

## Operating Context

- **Address:** Gibraltar 1051, Hurlingham, Buenos Aires ([Google Maps](https://www.google.com/maps/search/?api=1&query=Gibraltar+1051%2C+Hurlingham%2C+Buenos+Aires)).
- **Opening Hours (Monday to Saturday; closed Sunday):**
  - Winter: 9:00–14:00 and 17:00–21:30
  - Summer: 9:00–14:00 and 17:30–22:00
- **Fulfillment & Payment:** Store pickup (`Retiro en local`) by default, with optional checkout notes for delivery requests. Payment via Cash (`Efectivo`) or Transfer / MercadoPago / Alias.

## Capabilities and Constraints

- Routes: `/` (landing storefront), `/catalogo` (full catalog + catalog-visible offers, with `/precios` permanently redirecting to `/catalogo`), `/ofertas` (active combos and daily offers), `/admin` (Supabase-authenticated inventory/offers/settings panel), `/ig` (Instagram redirect).
- Backend: Supabase (`productos`, `categorias`, `ofertas`, `configuracion`) with localStorage fallback.
- Constraint: Keep pages lightweight and fast on mobile connections; avoid heavy image bloat.

## Brand Commitments

- **Name:** Despensa Quique (unified across public pages and WhatsApp templates).
- **Palette & Feel:** Warm espresso (`#24201D`), cream canvas (`#F8F5EE`), warm tan (`#BFA588` / `#785B3A` for accessible text), and WhatsApp green (`#117A3E`) for WhatsApp CTAs.
- **Voice:** Clear, warm, direct Argentine neighborhood tone without hype or fabricated claims.

## Evidence on Hand

- Brand logo assets in `public/logo/` (`logo.png`, `logo-352.png`, `logo-128.png`, `icon-192.png`, `icon-512.png`, `favicon-64.png`).
- Live product and offer data from Supabase (`productos`, `ofertas`).
- No real store photography on hand; landing uses one lightweight bespoke editorial image (`public/images/hero-despensa.webp`). Do not fabricate testimonials, delivery times, or unverified claims.

## Product Principles

1. **Real state over decoration:** Show live opening status from real hours and live products/offers from Supabase.
2. **Fast path to order:** Expose `/catalogo`, `/ofertas`, and WhatsApp ordering immediately without gates or filler.
3. **Neighborhood clarity:** Real address, Google Maps link, seasonal hours, and payment methods are easy to verify in seconds.
4. **Accessible & lightweight:** Mobile-first, WCAG AA contrast, 44px+ touch targets, and minimal asset weight.

## Accessibility & Inclusion

- Pinch-zoom enabled on every page (`viewport-fit=cover`, no `user-scalable=no`).
- WCAG AA contrast (≥4.5:1 body text, ≥3:1 large text), accessible form labels, keyboard focus preservation, and `prefers-reduced-motion` support.
