---
name: Despensa Quique
description: Warm neighborhood counter catalog and direct WhatsApp ordering system for a Hurlingham fiambrería, quesería, and despensa.
colors:
  espresso: "#24201D"
  ink: "#211E1B"
  curtain: "#1A1715"
  base: "#F8F5EE"
  surface-warm: "#F4EFE6"
  line: "#E8E1D5"
  muted: "#655E56"
  tan: "#BFA588"
  tan-hover: "#D4BCA2"
  tan-muted: "#A99278"
  tan-ink: "#785B3A"
  tan-light: "#F0E9DF"
  wa: "#117A3E"
  wa-hover: "#0E6633"
typography:
  display:
    fontFamily: "'Bricolage Grotesque', system-ui, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 900
    lineHeight: 1.15
    letterSpacing: "-0.025em"
  headline:
    fontFamily: "'Bricolage Grotesque', system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 900
    lineHeight: 1.2
    letterSpacing: "-0.025em"
  title:
    fontFamily: "'Hanken Grotesk', system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 800
    lineHeight: 1.375
  body:
    fontFamily: "'Hanken Grotesk', system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "'Hanken Grotesk', system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 800
    lineHeight: 1.25
    letterSpacing: "0.05em"
rounded:
  md: "8px"
  xl: "12px"
  2xl: "16px"
  3xl: "24px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
  2xl: "24px"
components:
  button-primary:
    backgroundColor: "{colors.espresso}"
    textColor: "#FFFFFF"
    rounded: "{rounded.2xl}"
    padding: "14px 20px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.curtain}"
  button-whatsapp:
    backgroundColor: "{colors.wa}"
    textColor: "#FFFFFF"
    rounded: "{rounded.2xl}"
    padding: "14px 20px"
    height: "44px"
  button-whatsapp-hover:
    backgroundColor: "{colors.wa-hover}"
  button-secondary:
    backgroundColor: "#FFFFFF"
    textColor: "{colors.espresso}"
    rounded: "{rounded.xl}"
    padding: "10px 16px"
    height: "44px"
  chip-filter:
    backgroundColor: "{colors.surface-warm}"
    textColor: "{colors.ink}"
    rounded: "{rounded.full}"
    padding: "10px 16px"
    height: "44px"
  chip-filter-active:
    backgroundColor: "{colors.espresso}"
    textColor: "#FFFFFF"
  card-catalog:
    backgroundColor: "#FFFFFF"
    textColor: "{colors.ink}"
    rounded: "{rounded.2xl}"
    padding: "16px"
  card-feature:
    backgroundColor: "{colors.espresso}"
    textColor: "#FFFFFF"
    rounded: "{rounded.3xl}"
    padding: "24px"
  input-search:
    backgroundColor: "#FFFFFF"
    textColor: "{colors.ink}"
    rounded: "{rounded.xl}"
    padding: "10px 16px 10px 36px"
    height: "44px"
---

# Design System: Despensa Quique

## Overview

**Creative North Star: "The Neighborhood Counter"**

Despensa Quique translates the warmth, honesty, and familiarity of an Argentine neighborhood fiambrería, quesería, and despensa (operating since 2012 in Hurlingham) into a fast, mobile-first digital storefront. The interface pairs warm butcher-paper cream canvases and roasted espresso anchors with crisp price legibility, live opening-hours transparency, and zero-friction ordering straight to WhatsApp.

Density is calibrated for mobile shopping on the go: scannable single-column product rows, generous 44px+ thumb targets for weight presets (`100 g` to `1 kg`) and quantity steppers, and persistent bottom order summaries that never obscure browsing. The aesthetic explicitly rejects bloated delivery-app tropes: no fake urgency countdowns, no cold corporate-supermarket sterile blues, no intrusive popups, and no heavy decorative photography that slows down mobile connections.

**Key Characteristics:**
- **Butcher-Paper & Espresso Contrast:** Warm cream background canvas paired with high-contrast white cards, warm sand borders, and deep matte-black / roasted espresso headers and primary actions.
- **Thumb-Ready Delicatessen Controls:** Minimum 44px touch targets across category pills, inline gram-weight selectors (`100 g`, `200 g`, `250 g`, `500 g`, `1 kg`), and `+ / −` quantity steppers.
- **Tabular Price Honesty:** Consistent `tabular-nums` alignment on every unit price, per-kilo rate, combo discount badge, and live order subtotal so numbers never jitter during interaction.
- **Direct WhatsApp Channel Discipline:** Dedicated emerald green (`wa`) reserved strictly for WhatsApp inquiry and checkout actions, never diluted on generic UI chrome.
- **Lightweight Mobile Resilience:** Offline-capable PWA caching (`/catalogo`, `/menu.json`), skeleton loading sheets, zero decorative image bloat, and complete `prefers-reduced-motion` parity.

## Colors

The palette evokes a traditional neighborhood delicatessen counter: warm cream paper, toasted wood and coffee darks, kraft-paper tan accents, and unmistakable emerald green for direct WhatsApp communication.

### Primary
- **Roasted Espresso** (`{colors.espresso}`): Primary brand anchor used for main navigation actions, active category pills, promo hero banners (`/ofertas` and `/eventos`), primary "Agregar al pedido" buttons, and theme metadata.
- **Aged Kraft Tan** (`{colors.tan}`): Warm delicatessen accent used for directional arrows, promo badge highlights on dark espresso surfaces, and secondary brand warmth (`{colors.tan-hover}` on hover, `{colors.tan-muted}` for subdued accents).
- **Toasted Hazelnut Ink** (`{colors.tan-ink}`): Accessible darkened tan (`≥4.5:1` on cream and white) used for overlines ("FIAMBRES • PICADAS • BEBIDAS"), inline map/catalog links, and `:focus-visible` keyboard outlines (`2px solid`).
- **Soft Kraft Wash** (`{colors.tan-light}`): Gentle warm tint used for consignment badges, salon portal cards, and subtle custom header pills.

### Secondary
- **Direct WhatsApp Emerald** (`{colors.wa}` / hover `{colors.wa-hover}`): Dedicated action color for the header WhatsApp button, floating cart bar checkout CTA, and modal "Enviar pedido por WhatsApp" submit button.

### Tertiary
- **Promo Amber Highlight** (`#FEF3C7` surface / `#78350F` text / `#FCD34D` border): Used for daily combo callouts, the "Ver Ofertas y Combos" action card, and inline kilo weight-picker buttons (`Elegir peso` with inline SVG scale icon).
- **Stock & Savings Emerald** (`#047857` text / `#ECFDF5` pill surface): Used for live "Abierto ahora" status indicators, combo savings callouts ("Ahorrás $..."), and active in-stock filter pills.

### Neutral
- **Warm Butcher Paper** (`{colors.base}`): Default page background across all public routes (`/`, `/catalogo`, `/ofertas`, `/eventos`) and `/admin`, replacing sterile pure white with welcoming neighborhood warmth.
- **Warm Parchment Surface** (`{colors.surface-warm}`): Secondary warm surface for subtle container differentiation.
- **Pure Counter White** (`#FFFFFF`): Card, input, and modal surface color that lifts product rows and offer cards cleanly off the cream canvas.
- **Deep Counter Ink** (`{colors.ink}`): High-contrast primary body and product title ink, paired with `{colors.curtain}` for deep dark surfaces.
- **Seasoned Stone Muted** (`{colors.muted}`): Secondary copy for product descriptions, store schedules, unit suffixes (`/kg`, `c/u`), and strikethrough regular prices.
- **Warm Sand Hairline** (`{colors.line}`): Crisp `1px` structural border that defines cards, inputs, sticky headers, and section dividers without heavy drop shadows.

### Named Rules
**The WhatsApp Green Reservation Rule.** `{colors.wa}` is reserved exclusively for actions that open or submit a WhatsApp conversation. Never use WhatsApp green for generic "Add to cart" buttons; adding items to the order uses Roasted Espresso (`{colors.espresso}`) or neutral stone controls.

**The Accessible Tan Text Rule.** Never use raw `{colors.tan}` for body or label text on light cream (`{colors.base}`) or white backgrounds. Always switch to `{colors.tan-ink}` on light surfaces, reserving `{colors.tan}` for dark `{colors.espresso}` backgrounds.

## Typography

**Display Font:** Bricolage Grotesque (with `system-ui, sans-serif` fallback)
**Body Font:** Hanken Grotesk (with `system-ui, sans-serif` fallback)

**Character:** Bold, grounded, and immediately scannable on small mobile screens. Heavy display weights (`800–900`) give the storefront and prices an authoritative neighborhood-signage presence, while clean geometric sans body copy keeps dense product lists effortless to read.

### Hierarchy
- **Display** (Weight `800–900`, `1.875rem–3.5rem` / `30px–56px`, line-height `1.02–1.15`, tracking `-0.03em`): Storefront brand title on the `/` split sanctuary (`3.5rem` on desktop) and high-impact offer prices (`text-2xl sm:text-3xl font-black`) on `/ofertas`.
- **Headline** (Weight `900`, `1.25rem–1.5rem` / `20px–24px`, line-height `1.2`, tracking `-0.025em`): Page hero headers ("Combos y Ofertas Activas", "Lista para Eventos a Consignación") and sticky store header title.
- **Title** (Weight `700–800`, `0.875rem–1.125rem` / `14px–18px`, line-height `1.375`): Product names in catalog rows (`text-sm font-bold`), offer card titles (`text-base sm:text-lg font-extrabold`), and modal headers.
- **Body** (Weight `400–500`, `0.75rem–0.875rem` / `12px–14px`, line-height `1.5`): Product descriptions (`line-clamp-2`), store hours, address details, and checkout helper text.
- **Label** (Weight `700–900`, `0.6875rem–0.75rem` / `11px–12px`, line-height `1.25`, tracking `0.05em–0.2em` when uppercase): Category sheet headers, status pills ("Abierto ahora", "-15% OFF"), and form field labels.

### Named Rules
**The Tabular Price Invariant.** Every price, discount percentage, gram weight (`100 g`, `250 g`), stock counter, and subtotal must apply `tabular-nums` (`font-variant-numeric: tabular-nums`) so digits align vertically and never shift layout width when quantities increment.

**The Mobile Input Zoom Guard.** Search and form inputs on mobile use `text-[1rem] sm:text-sm` (`16px` on viewports under `640px`, `14px` on larger screens—avoiding `text-base`, which collides with `--color-base` in Tailwind v4) so iOS Safari never triggers an unwanted viewport zoom on focus.

## Layout

The layout system is mobile-first and purposefully constrained to single-column reading and thumb reach on phones, expanding cleanly for store administration:

- **Container Widths:**
  - `/` (Landing Portal): Asymmetric `55% / 45%` full-viewport split (`min-h-dvh`, `lg:grid-cols-[55%_45%]`) pairing a matte-black (`#141210`) left brand sanctuary (centered `160px–240px` cream logo plaque, display title, and Gibraltar 1051 map link) with a `{colors.base}` right action column (`max-w-[340px]` compact `44px–48px` action stack, top status badge, and `/admin` `Ingresar` link); stacks cleanly vertically on mobile.
  - `/catalogo` (Public Price-Ledger Catalog): `max-w-4xl` (`896px`) centered workspace (`px-4 sm:px-6 pt-5 pb-36`) featuring a sticky search & wrapping category pill bar above grouped white hairline price-list sheets and `144px` bottom padding (`pb-36`) so the floating cart bar never covers the footer.
  - `/ofertas` (Promo Counter Tickets): `max-w-4xl` (`896px`) centered container (`px-4 sm:px-6 pt-5 pb-36`) presenting stacked two-part counter tickets (`grid-cols-1 md:grid-cols-[minmax(0,1fr)_280px]`: white left detail sheet paired with `#F4EFE6` right price/discount/action stub).
  - `/eventos` (Salon Storefront): `max-w-xl` (`576px`) centered container (`px-4 pt-4 pb-36`).
  - `/admin` (Management Panel): `max-w-4xl` (`896px`) container (`px-4 py-5`) accommodating 2-to-4 column KPI metric grids (`grid-cols-2 sm:grid-cols-4`) and responsive inventory tables.
- **Sticky Coordination:** The top store header (`#site-header`) is sticky (`top-0 z-30`) in `#141210/95 backdrop-blur-md` and dynamically syncs its pixel height to `--header-h` via `ResizeObserver`. The `/catalogo` search & category filter bar pins directly beneath it using `sticky top-(--header-h) z-20 bg-base/95`.
- **Spacing Rhythm:** Tight `10px` (`gap-2.5` / `space-y-2.5`) vertical rhythm between catalog rows within a category, and `24px` (`space-y-6`) separation between category groups.

## Elevation & Depth

Despensa Quique uses **Border-First Tonal Layering with Functional Lift**. At rest, cards sit on the `{colors.base}` cream canvas defined primarily by their crisp white fill (`#FFFFFF`), a `1px` warm sand border (`{colors.line}`), and a whisper-quiet resting shadow (`shadow-2xs`). Pronounced elevation is reserved strictly for floating interaction layers that sit above the scrolling document: the sticky header, the bottom floating order bar (`#cart-bar`), native `<dialog>` modals, and top toast alerts.

### Shadow Vocabulary
- **Resting Card Whisper** (`shadow-2xs` / `0 1px 2px 0 rgba(0, 0, 0, 0.05)`): Default elevation for product rows, filter buttons, search inputs, and footer cards, always paired with `border border-line`.
- **Interactive Card Lift** (`shadow-xs` to `shadow-md`): Applied to primary CTA buttons, `/ofertas` feature cards, and hover states on interactive cards.
- **Floating Action Layer** (`shadow-xl` to `shadow-2xl` / `0 25px 50px -12px rgba(0, 0, 0, 0.25)`): Reserved for the fixed bottom cart bar (`#cart-bar`), `<dialog>` checkout/admin modals (paired with `backdrop:bg-ink/40`), the landing brand emblem frame, and fixed top toast notifications.

### Named Rules
**The Border-Before-Shadow Rule.** Never rely on drop shadow alone to separate a light card from the `{colors.base}` canvas. Every white card, input, and secondary button must carry an explicit `1px` border (`{colors.line}`, or `amber-300/80` on featured offer rows).

## Shapes

The form language is soft, approachable, and nested like neatly packaged counter goods:

- **Outer Hero & Modal Containers (`24px–28px` / `{rounded.3xl}`):** Used on `/ofertas` and `/eventos` hero banners, full offer cards, footer info cards, `<dialog>` modals, and the landing logo plaque (`28px` radius in `#F6F2EA` with a subtle `tan/35` ring on `#141210`).
- **Catalog Cards & Primary CTAs (`16px` / `{rounded.2xl}`):** Used on compact catalog product rows (`.catalog-card`), primary navigation buttons, header WhatsApp CTA, and the floating `#cart-bar`.
- **Inputs, Inner Buttons & Steppers (`12px` / `{rounded.xl}`):** Used on search bars, form fields, "Agregar" / "Elegir peso" buttons, and stepper containers, with `8px` (`{rounded.md}` / `rounded-lg`) for the nested `+` and `−` buttons inside a stepper.
- **Status Badges & Filter Pills (`9999px` / `{rounded.full}`):** Used for category filters (`.cat-pill` — horizontal scroll on mobile, wrapping cleanly at `sm:` and above), live open/closed store badges, and discount pills (`-15% OFF`).

## Components

Components are **tactile, thumb-ready, and unambiguous**—engineered for one-handed mobile operation with immediate visual feedback (`active:scale-95` or `active:scale-98`), explicit `44px` minimum hit areas (`min-h-11` / `size-11`), uniform stroke inline SVG icons, and preserved keyboard focus during live DOM updates.

### Buttons
- **Shape:** Generously rounded rectangles (`16px` `{rounded.2xl}` for primary/hero actions; `12px` `{rounded.xl}` for card-level actions).
- **Primary (`button-primary`):** Solid `{colors.espresso}` background, `#FFFFFF` extrabold text (`12px–14px`), `1px` dark stone border (`#292524`), and `{colors.tan}` directional or `+` accent icon.
- **WhatsApp Action (`button-whatsapp`):** Solid `{colors.wa}` background (`{colors.wa-hover}` on hover), `#FFFFFF` extrabold text, inline SVG chat icon, minimum `44px` height.
- **Promo / Weight Action:** Warm amber tint (`#FFFBEB`), dark amber text (`#451A03`), `1px` amber border (`#FCD34D`), used for "Ver Ofertas y Combos" and `Elegir peso`.
- **Hover / Focus / Active:** Tactile press compression (`active:scale-95` or `active:scale-98`), `2px solid {colors.tan-ink}` focus ring with `2px` offset, and `prefers-reduced-motion` transform suppression.

### Chips
- **Style:** Full-pill (`{rounded.full}`), `44px` minimum height (`min-h-11`), `16px` horizontal padding (`px-4`), `12px–14px` semibold text, arranged as a horizontal scroll strip on mobile that wraps cleanly on `sm:`+ viewports (`py-1.5` prevents focus-ring clipping).
- **State:** Unselected default uses `#FFFFFF` with `1px solid {colors.line}` and `{colors.ink}` text; unselected `"Ofertas"` pill uses warm amber (`#FFFBEB` with `#FDE68A` border); selected state (`aria-pressed="true"`) uses solid `{colors.espresso}` with `#FFFFFF` text; stock toggle button switches to emerald (`#ECFDF5` / `#6EE7B7` border / `#065F46` text) when active.

### Cards / Containers
- **Corner Style:** `16px` (`{rounded.2xl}`) for compact catalog and inline offer rows; `24px` (`{rounded.3xl}`) for full `/ofertas` cards, hero banners, and footer cards.
- **Background:** `#FFFFFF` for available items; `#FAFAF9` (`stone-50`) for out-of-stock items; `{colors.espresso}` for top section banners.
- **Shadow Strategy:** `shadow-2xs` at rest, lifting to `shadow-xs` or `shadow-md` on hover.
- **Border:** `1px solid {colors.line}` (`1px solid #FCD34D` on inline catalog offer rows).
- **Internal Padding:** `14px–16px` (`p-3.5 sm:p-4`) on compact catalog rows; `20px–24px` (`p-5 sm:p-6`) on full offer cards and banners.

### Inputs / Fields
- **Style:** `12px` radius (`{rounded.xl}`), `#FFFFFF` background (`#FAFAF9` in `/admin`), `1px solid {colors.line}`, minimum `44px` height (`min-h-11`), `16px` font size on mobile (`text-[1rem] sm:text-sm`, avoiding Tailwind v4 `--color-base` collision on `text-base`), espresso caret (`caret-color: var(--color-espresso)`).
- **Focus:** Subtle ring (`focus:ring-2 focus:ring-ink/10`) with darkened stone border (`focus:border-stone-400`) and keyboard focus outline (`2px solid {colors.tan-ink}`).
- **Error / Disabled:** Validation errors highlight the border in `#DC2626` (`border-red-600`), set `aria-invalid="true"`, and reveal an inline `role="alert"` message in `#B91C1C` (`text-xs font-semibold text-red-700`).

### Navigation
- **Sticky Store Header (`#site-header`):** Sticky dark top bar (`#141210/95 backdrop-blur-md border-b border-white/10`) containing the framed `#F6F2EA` store logo, **Despensa Quique** display title, live hours status pill ("Abierto ahora" in emerald or "Cerrado" in warm tan), a two-tab sub-navigation bar (`Catálogo` and `Ofertas y Combos`) where the active route (`aria-current="page"`) is filled in `{colors.base}` with `{colors.espresso}` text, and a right-aligned `{colors.wa}` WhatsApp inquiry button. Storefront headers intentionally exclude `/admin` links (`Acceso Admin` lives in the footer and `/` portal).

### Delicatessen Weight Picker & Quantity Stepper (Signature Component)
- **Purpose:** Allows customers to buy deli items by weight (`unidad === 'kg'`) or by unit (`c/u`) directly inside the catalog row without opening a separate product page.
- **Behavior:** Tapping `Elegir peso` expands the row inline to reveal five `44px`-tall preset gram pills (`100 g`, `200 g`, `250 g`, `500 g`, `1 kg`) in warm amber plus a warm close (`×`) button. Once added, the control morphs into a `{colors.surface-warm}` stepper container (`rounded-xl p-1 border border-line`) with `44px` (`size-11`) white `−` and `+` buttons flanking a live `tabular-nums` quantity readout (`250 g` or `2`) and an inline emerald subtotal (`· $3.500`). Focus is programmatically preserved across DOM re-renders.

### Floating Cart Bar & Checkout Modal (Signature Component)
- **Floating Bar (`#cart-bar`):** Fixed at the bottom of the viewport respecting safe areas (`bottom-[max(1rem,env(safe-area-inset-bottom))]`), styled in matte black (`#141210`), `16px` radius (`{rounded.2xl}`), `shadow-2xl`, showing item count, animated emerald total (`#34D399`), and a `{colors.wa}` "Revisar pedido" button. Slides in via `cubic-bezier(0.16, 1, 0.3, 1)`.
- **Checkout Dialog (`#cart-modal`):** Native `<dialog>` (`rounded-3xl border border-line max-w-md w-[92vw] backdrop:bg-ink/45`) with `44px` (`size-11`) item steppers, radio toggle pills for delivery mode (`Retiro en local` vs. `Envío a domicilio` with inline SVGs using `has-[:checked]:bg-espresso`), persisted customer preferences, and a full-width `{colors.wa}` submit button that formats and opens the WhatsApp order synchronously.

## Do's and Don'ts

### Do:
- **Do** keep `{colors.base}` (`#F8F5EE`) as the primary page background across all public and admin views to preserve the warm neighborhood counter identity.
- **Do** enforce `min-h-11` / `size-11` (`44px` minimum) on all interactive buttons, category pills, weight presets, and quantity steppers.
- **Do** apply `tabular-nums` to all prices, discounts, weights, and subtotals.
- **Do** use `{colors.tan-ink}` (`#785B3A`) for tan text, links, and focus outlines on cream or white backgrounds to guarantee WCAG AA contrast (`≥4.5:1`).
- **Do** preserve `pb-36` bottom padding on scrollable store pages so the floating `#cart-bar` never overlaps the final product card or footer actions.
- **Do** maintain `prefers-reduced-motion: reduce` support for all entrance animations, dialog transitions, and loading indicators.

### Don't:
- **Don't** use `{colors.wa}` (`#117A3E`) on non-WhatsApp buttons; adding items to the order or navigating between pages must use `{colors.espresso}`, amber promo tints, or neutral stone.
- **Don't** use raw `{colors.tan}` (`#BFA588`) as text on white or `{colors.base}` backgrounds (fails WCAG contrast); reserve it for dark `{colors.espresso}` surfaces.
- **Don't** disable pinch-to-zoom (`user-scalable=no` or `maximum-scale=1`) on any page, or set mobile form input text below `16px` (`text-[1rem]`).
- **Don't** add unrequested product photos to catalog rows or fabricate reviews, countdown timers, or delivery promises; `.catalog-card` rows are intentionally text-and-price focused for instant mobile scanning.
