import { fetchEventProducts, getEventProductPrice, isPicadaCategory } from './services/products.service.js';
import { fetchOffers, isOfferVisibleIn } from './services/offers.service.js';
import { syncSettings } from './services/settings.service.js';
import { eventosCartStore, getOfferCartId, formatGrams, getItemSubtotal } from './state/cart.state.js';
import { formatPrice, formatVigencia, calculateDiscountPercent, calculateSavings } from './utils/formatters.js';
import { escapeHtml } from './utils/html.js';
import { showToast, initCartDrawer, initHeader, initFooter } from './components/index.js';

let eventProducts = [];
let eventOffers = [];
let activeCategory = 'Todas';
let searchQuery = '';
let openWeightPickerId = null;
let searchTimer = null;

const OFFERS_FILTER = '__ofertas__';
const CONSIG_FILTER = '__consignacion__';
const DIRECTA_FILTER = '__directa__';
const WEIGHT_PRESETS = [100, 200, 250, 500, 1000];

const EVT_ICONS = {
  flame: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>`,
  scale: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="M7 21h10"/><path d="M12 3v18"/><path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"/></svg>`,
  clock: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`,
  searchOff: `<svg class="w-7 h-7 text-muted mx-auto" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/><path d="M8.5 11h5"/></svg>`,
  close: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>`
};

export async function loadEventCatalog() {
  const listEl = document.getElementById('eventos-lista');
  if (listEl) {
    listEl.innerHTML = `
      <div class="py-12 text-center">
        <div class="inline-block w-6 h-6 border-2 border-ink border-t-transparent rounded-full animate-spin"></div>
        <p class="text-xs text-muted mt-2">Cargando lista para salones...</p>
      </div>`;
  }

  try {
    const [products, rawOffers] = await Promise.all([
      fetchEventProducts(),
      fetchOffers().catch(() => [])
    ]);
    eventProducts = products.filter(p => p.disponible !== false && p.salon_modalidad !== 'none');
    eventOffers = rawOffers.filter(o => isOfferVisibleIn(o, 'eventos'));
    if (activeCategory === OFFERS_FILTER && !eventOffers.length) {
      activeCategory = 'Todas';
    }
    renderFilters();
    renderProducts();
  } catch (err) {
    console.error('Eventos catalog load failed:', err);
    if (listEl) {
      listEl.innerHTML = `
        <div class="p-8 text-center bg-white rounded-3xl border border-line space-y-3 shadow-2xs" role="alert">
          <p class="text-sm font-bold text-ink">No pudimos cargar la lista de eventos</p>
          <p class="text-xs text-muted">Verificá tu conexión e intentá nuevamente.</p>
          <button id="btn-retry-eventos" type="button"
            class="inline-flex items-center justify-center rounded-xl bg-espresso hover:bg-stone-900 active:scale-95 text-white min-h-11 px-5 text-xs font-bold cursor-pointer transition-all">
            Reintentar
          </button>
        </div>`;
    }
  }
}

function getFilterPillClass(isSelected, isOffers = false) {
  if (isSelected) return 'bg-espresso text-white border border-espresso shadow-2xs';
  if (isOffers) return 'bg-amber-50 hover:bg-amber-100 text-amber-950 border border-amber-200';
  return 'bg-white hover:bg-surface-warm text-ink border border-line';
}

function syncActiveFilterPills() {
  const filtersEl = document.getElementById('eventos-filters');
  if (!filtersEl) return;

  filtersEl.querySelectorAll('.cat-pill').forEach(btn => {
    const key = btn.getAttribute('data-cat');
    const isSelected = key === activeCategory;
    const isOffers = key === OFFERS_FILTER;
    btn.setAttribute('aria-pressed', String(isSelected));
    btn.className = `cat-pill shrink-0 rounded-full inline-flex items-center gap-2 min-h-11 px-4 text-xs sm:text-sm font-semibold transition-all cursor-pointer ${getFilterPillClass(isSelected, isOffers)}`;
    const badge = btn.querySelector('.cat-count');
    if (badge) {
      badge.className = `cat-count text-xs font-bold tabular-nums rounded-full px-2 py-0.5 ${
        isSelected ? 'bg-white/15 text-tan-hover' : 'bg-surface-warm text-muted'
      }`;
    }
  });
}

function renderFilters() {
  const filtersEl = document.getElementById('eventos-filters');
  if (!filtersEl) return;

  const consigCount = eventProducts.filter(p => p.salon_modalidad === 'consignacion').length;
  const directaCount = eventProducts.filter(p => p.salon_modalidad === 'directa').length;

  const countsByCategory = new Map();
  for (const p of eventProducts) {
    if (!p.categoria) continue;
    if (directaCount > 0 && isPicadaCategory(p.categoria) && p.salon_modalidad === 'directa') continue;
    countsByCategory.set(p.categoria, (countsByCategory.get(p.categoria) || 0) + 1);
  }

  const items = [
    { key: 'Todas', label: 'Todas', count: eventProducts.length, isOffers: false },
    ...(eventOffers.length ? [{ key: OFFERS_FILTER, label: 'Promos', count: eventOffers.length, isOffers: true }] : []),
    ...(consigCount > 0 ? [{ key: CONSIG_FILTER, label: 'A consignación', count: consigCount, isOffers: false }] : []),
    ...(directaCount > 0 ? [{ key: DIRECTA_FILTER, label: 'Picadas (sin consig.)', count: directaCount, isOffers: false }] : []),
    ...Array.from(countsByCategory.entries()).map(([cat, count]) => ({
      key: cat,
      label: cat,
      count,
      isOffers: false
    }))
  ];

  filtersEl.innerHTML = items.map(({ key, label, count, isOffers }) => {
    const safeKey = escapeHtml(key);
    const safeLabel = escapeHtml(label);
    const isSelected = key === activeCategory;
    return `
      <button type="button" data-cat="${safeKey}" aria-pressed="${isSelected}"
        class="cat-pill shrink-0 rounded-full inline-flex items-center gap-2 min-h-11 px-4 text-xs sm:text-sm font-semibold transition-all cursor-pointer ${getFilterPillClass(isSelected, isOffers)}">
        <span class="inline-flex items-center gap-1.5">
          ${isOffers ? EVT_ICONS.flame : ''}
          <span>${safeLabel}</span>
        </span>
        <span class="cat-count text-xs font-bold tabular-nums rounded-full px-2 py-0.5 ${isSelected ? 'bg-white/15 text-tan-hover' : 'bg-surface-warm text-muted'}">${count}</span>
      </button>
    `;
  }).join('');

  filtersEl.querySelectorAll('.cat-pill').forEach(btn => {
    btn.addEventListener('click', () => {
      activeCategory = btn.getAttribute('data-cat');
      syncActiveFilterPills();
      renderProducts();
    });
  });
}

function renderWeightPicker(p) {
  const safeId = escapeHtml(p.id);
  const safeName = escapeHtml(p.nombre);
  return `
    <div class="flex flex-wrap items-center justify-end gap-1.5" role="group" aria-label="Elegir peso para ${safeName}">
      ${WEIGHT_PRESETS.map(g => `
        <button type="button" data-add-weight="${safeId}" data-grams="${g}"
          class="rounded-xl bg-amber-50 hover:bg-amber-100 active:scale-95 text-amber-950 border border-amber-300 min-h-11 px-2.5 text-xs font-extrabold transition-all cursor-pointer tabular-nums">
          ${formatGrams(g)}
        </button>
      `).join('')}
      <button type="button" data-close-weight="${safeId}" aria-label="Cerrar selector de peso"
        class="rounded-xl bg-surface-warm hover:bg-tan-light text-espresso border border-line size-11 inline-flex items-center justify-center cursor-pointer">
        ${EVT_ICONS.close}
      </button>
    </div>
  `;
}

function renderProductControls(p) {
  const isAvailable = p.disponible !== false;
  const inCart = eventosCartStore.getQuantity(p.id);
  const isKg = p.unidad === 'kg';
  const safeId = escapeHtml(p.id);
  const safeName = escapeHtml(p.nombre);

  if (!isAvailable) {
    return `
      <button disabled class="rounded-xl bg-stone-100 text-muted min-h-11 px-3 text-xs font-bold cursor-not-allowed">
        Sin stock
      </button>
    `;
  }

  if (isKg && inCart === 0) {
    if (openWeightPickerId === String(p.id)) {
      return renderWeightPicker(p);
    }
    return `
      <button type="button" data-open-weight="${safeId}"
        class="btn-add-item rounded-xl bg-amber-50 hover:bg-amber-100 active:scale-95 text-amber-950 border border-amber-300 min-h-11 px-3.5 text-xs font-bold transition-all flex items-center gap-1.5 shadow-2xs cursor-pointer">
        ${EVT_ICONS.scale}
        <span>Elegir peso</span>
      </button>
    `;
  }

  if (inCart === 0) {
    return `
      <button type="button" data-add-id="${safeId}"
        class="btn-add-item rounded-xl bg-stone-100 hover:bg-stone-200 active:scale-95 text-stone-800 min-h-11 px-4 text-xs font-bold transition-all flex items-center gap-1 shadow-2xs cursor-pointer">
        <span class="text-sm leading-none">+</span>
        <span>Agregar</span>
      </button>
    `;
  }

  const displayQty = isKg ? formatGrams(inCart) : String(inCart);
  return `
    <div class="flex items-center gap-2 bg-stone-100 rounded-xl p-1 border border-stone-200">
      <button type="button" data-dec-id="${safeId}" aria-label="Quitar ${isKg ? '100 g de ' : 'uno de '}${safeName}"
        class="size-11 rounded-lg bg-white shadow-2xs flex items-center justify-center font-bold text-base text-stone-700 active:scale-90 cursor-pointer">
        −
      </button>
      <span class="text-xs sm:text-sm font-extrabold text-ink min-w-10 text-center tabular-nums" aria-live="polite">${displayQty}</span>
      <button type="button" data-inc-id="${safeId}" aria-label="Agregar ${isKg ? '100 g más de ' : 'uno más de '}${safeName}"
        class="size-11 rounded-lg bg-white shadow-2xs flex items-center justify-center font-bold text-base text-stone-700 active:scale-90 cursor-pointer">
        +
      </button>
    </div>
  `;
}

function renderEventOfferControls(o) {
  const inCart = eventosCartStore.getQuantity(getOfferCartId(o.id));
  const maxStock = o.stock_limite || 99;
  const safeId = escapeHtml(o.id);
  const safeTitle = escapeHtml(o.titulo);

  if (inCart === 0) {
    return `
      <button type="button" data-add-oferta="${safeId}"
        class="btn-add-item rounded-xl bg-espresso hover:bg-stone-900 active:scale-95 text-white min-h-11 px-4 text-xs font-bold transition-all flex items-center gap-1 shadow-2xs cursor-pointer">
        <span class="text-sm text-tan leading-none">+</span>
        <span>Agregar</span>
      </button>
    `;
  }

  return `
    <div class="flex items-center gap-2 bg-stone-100 rounded-xl p-1 border border-stone-200">
      <button type="button" data-dec-oferta="${safeId}" aria-label="Quitar un pack de ${safeTitle}"
        class="size-11 rounded-lg bg-white shadow-2xs flex items-center justify-center font-bold text-base text-stone-700 active:scale-90 cursor-pointer">
        −
      </button>
      <span class="text-xs sm:text-sm font-extrabold text-ink min-w-6 text-center tabular-nums" aria-live="polite">${inCart}</span>
      <button type="button" data-inc-oferta="${safeId}" aria-label="Agregar otro pack de ${safeTitle}" ${inCart >= maxStock ? 'disabled class="size-11 rounded-lg bg-stone-200 text-muted flex items-center justify-center font-bold text-base cursor-not-allowed"' : 'class="size-11 rounded-lg bg-white shadow-2xs flex items-center justify-center font-bold text-base text-stone-700 active:scale-90 cursor-pointer"'}>
        +
      </button>
    </div>
  `;
}

function updateEventosCount(offersCount, productsCount) {
  const countEl = document.getElementById('eventos-count');
  if (!countEl) return;
  const total = offersCount + productsCount;
  if (total === 0) {
    countEl.textContent = 'Sin coincidencias';
    return;
  }
  countEl.textContent = `${total} ${total === 1 ? 'opción disponible' : 'opciones disponibles'}`;
}

function renderEventSheet(title, subtitle, count, rowsHtml, badgeCls = 'bg-surface-warm text-muted border-line') {
  return `
    <section class="rounded-2xl border border-line bg-white shadow-2xs overflow-hidden">
      <div class="px-4 sm:px-5 py-3 bg-surface-warm/80 border-b border-line flex items-center justify-between gap-2">
        <div class="min-w-0">
          <h2 class="text-xs font-extrabold uppercase tracking-[0.12em] text-tan-ink">${escapeHtml(title)}</h2>
          ${subtitle ? `<p class="text-[11px] text-muted mt-0.5">${escapeHtml(subtitle)}</p>` : ''}
        </div>
        <span class="shrink-0 text-xs font-bold rounded-full border px-2 py-0.5 tabular-nums ${badgeCls}">${count} ${count === 1 ? 'ítem' : 'ítems'}</span>
      </div>
      <div class="divide-y divide-line">
        ${rowsHtml}
      </div>
    </section>
  `;
}

function renderEventOfferCard(o) {
  const inCart = eventosCartStore.getQuantity(getOfferCartId(o.id));
  const pct = calculateDiscountPercent(o.precio_regular, o.precio_oferta);
  const ahorro = calculateSavings(o.precio_regular, o.precio_oferta);
  const vigenciaInfo = formatVigencia(o.vigencia_hasta);
  const safeId = escapeHtml(o.id);
  const safeTitle = escapeHtml(o.titulo);
  const safeDesc = escapeHtml(o.descripcion);

  return `
    <article class="px-4 sm:px-5 py-3.5 hover:bg-base/40 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div class="min-w-0 flex-1 space-y-1">
        <div class="flex items-center gap-1.5 flex-wrap">
          <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-espresso text-tan uppercase tracking-tight tabular-nums">
            ${EVT_ICONS.flame}
            <span>${pct ? `-${pct}% OFF · Pack` : 'Pack / Promo'}</span>
          </span>
          ${o.stock_limite ? `
            <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-surface-warm text-espresso tabular-nums">
              ${o.stock_limite < 5 ? 'Últimas ' + escapeHtml(o.stock_limite) : 'Quedan ' + escapeHtml(o.stock_limite)}
            </span>
          ` : ''}
          ${vigenciaInfo ? `
            <span class="inline-flex items-center gap-1 text-xs font-semibold text-muted tabular-nums">
              ${EVT_ICONS.clock}
              <span>${escapeHtml(vigenciaInfo.label)}</span>
            </span>
          ` : ''}
        </div>
        <h3 class="font-bold text-sm sm:text-[1rem] text-espresso leading-snug break-words">${safeTitle}</h3>
        ${safeDesc ? `<p class="text-xs text-muted leading-relaxed line-clamp-2 break-words">${safeDesc}</p>` : ''}
      </div>

      <div class="shrink-0 flex items-center justify-between sm:justify-end gap-3 sm:gap-5">
        <div class="text-left sm:text-right tabular-nums">
          <div class="flex items-baseline sm:justify-end gap-2">
            <span class="text-sm sm:text-[1rem] font-black text-espresso">${formatPrice(o.precio_oferta)}</span>
            ${o.precio_regular ? `<span class="text-xs text-muted line-through">${formatPrice(o.precio_regular)}</span>` : ''}
          </div>
          ${ahorro > 0 ? `<p class="text-xs font-bold text-emerald-700">Ahorrás ${formatPrice(ahorro)}</p>` : ''}
        </div>

        <div class="shrink-0 flex items-center" data-oferta-controls="${safeId}" data-qty="${inCart}">
          ${renderEventOfferControls(o)}
        </div>
      </div>
    </article>
  `;
}

function renderProductCard(p) {
  const isAvailable = p.disponible !== false;
  const isKg = p.unidad === 'kg';
  const eventPrice = getEventProductPrice(p);
  const hasSpecialPrice = p.precio_consignacion != null && Number(p.precio_consignacion) > 0 && Number(p.precio_consignacion) !== Number(p.precio);
  const inCart = eventosCartStore.getQuantity(p.id);
  const cartItem = eventosCartStore.getItem(p.id);
  const safeId = escapeHtml(p.id);
  const safeName = escapeHtml(p.nombre);
  const safeDesc = escapeHtml(p.descripcion);
  const isPickerOpen = isKg && inCart === 0 && openWeightPickerId === String(p.id);
  const isDirecta = p.salon_modalidad === 'directa';
  const modeBadge = isDirecta
    ? '<span class="px-2 py-0.5 rounded bg-amber-100 text-amber-950 border border-amber-200 text-[10px] font-bold">Sin consignación · Venta directa</span>'
    : '<span class="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold">A consignación</span>';

  return `
    <div class="catalog-card px-4 sm:px-5 py-3.5 hover:bg-base/40 transition-colors flex ${isPickerOpen ? 'flex-col sm:flex-row sm:items-center' : 'items-center'} justify-between gap-3">
      <div class="min-w-0 flex-1">
        <div class="flex items-center gap-1.5 flex-wrap">
          <span class="font-bold text-sm sm:text-[1rem] text-ink leading-snug break-words">${safeName}</span>
          ${modeBadge}
          ${hasSpecialPrice ? '<span class="px-2 py-0.5 rounded bg-tan-light text-espresso border border-tan/50 text-[10px] font-bold">Tarifa Salón</span>' : ''}
        </div>
        ${safeDesc ? `<p class="text-xs text-muted mt-0.5 leading-relaxed line-clamp-2 break-words">${safeDesc}</p>` : ''}
      </div>

      <div class="shrink-0 flex ${isPickerOpen ? 'flex-col items-end gap-2' : 'items-center gap-3 sm:gap-5'}">
        <div class="flex items-baseline gap-1.5 flex-wrap justify-end">
          <p class="text-sm sm:text-[1rem] font-extrabold text-espresso tabular-nums">${formatPrice(eventPrice)}${isKg ? '<span class="text-xs font-semibold text-muted"> /kg</span>' : ''}</p>
          ${cartItem && isKg ? `<span class="text-xs font-bold text-emerald-700 tabular-nums">· ${formatPrice(getItemSubtotal(cartItem))}</span>` : ''}
        </div>

        <div class="shrink-0 flex items-center" data-card-controls="${safeId}" data-qty="${inCart}">
          ${renderProductControls(p)}
        </div>
      </div>
    </div>
  `;
}

function renderProducts() {
  const listEl = document.getElementById('eventos-lista');
  if (!listEl) return;

  const now = new Date();
  const liveOffers = eventOffers.filter(o => isOfferVisibleIn(o, 'eventos', now));
  const matchingOffers = (activeCategory === 'Todas' || activeCategory === OFFERS_FILTER)
    ? liveOffers.filter(o => {
        if (!searchQuery) return true;
        return ((o.titulo || '') + ' ' + (o.descripcion || '')).toLowerCase().includes(searchQuery);
      })
    : [];

  const filtered = activeCategory === OFFERS_FILTER
    ? []
    : eventProducts.filter(p => {
        if (p.disponible === false) return false;
        let matchCat = activeCategory === 'Todas' || p.categoria === activeCategory;
        if (activeCategory === CONSIG_FILTER) matchCat = p.salon_modalidad === 'consignacion';
        if (activeCategory === DIRECTA_FILTER) matchCat = p.salon_modalidad === 'directa';
        const matchQuery = ((p.nombre || '') + ' ' + (p.descripcion || '') + ' ' + (p.categoria || '')).toLowerCase().includes(searchQuery);
        return matchCat && matchQuery;
      });

  updateEventosCount(matchingOffers.length, filtered.length);

  if (!matchingOffers.length && !filtered.length) {
    listEl.innerHTML = `
      <div class="py-12 px-4 text-center text-muted bg-white rounded-3xl border border-line space-y-3 shadow-2xs">
        ${EVT_ICONS.searchOff}
        <p class="text-sm font-bold text-espresso">No encontramos opciones para eventos</p>
        <p class="text-xs text-muted">Probá con otra palabra o limpiá los filtros activos.</p>
        <div class="pt-1">
          <button type="button" data-reset-eventos
            class="inline-flex items-center justify-center rounded-xl bg-surface-warm hover:bg-tan-light active:scale-95 text-espresso border border-line min-h-11 px-5 text-xs font-bold transition-all cursor-pointer">
            Ver todos
          </button>
        </div>
      </div>`;
    return;
  }

  const offersHtml = matchingOffers.length ? `
    <section class="rounded-2xl border border-amber-300/80 bg-white shadow-2xs overflow-hidden" aria-label="Promos y Packs para Eventos">
      <div class="px-4 sm:px-5 py-3 bg-amber-50/70 border-b border-amber-200/80 flex items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <span class="text-tan-ink">${EVT_ICONS.flame}</span>
          <h2 class="text-xs font-extrabold uppercase tracking-[0.12em] text-espresso">Promos y Packs para Eventos</h2>
        </div>
        <span class="text-xs font-bold text-amber-950 bg-amber-100 rounded-full px-2 py-0.5 tabular-nums">${matchingOffers.length}</span>
      </div>
      <div class="divide-y divide-line">
        ${matchingOffers.map(renderEventOfferCard).join('')}
      </div>
    </section>
  ` : '';

  let productsHtml = '';
  if (filtered.length) {
    if (activeCategory === 'Todas' && !searchQuery) {
      const consigItems = filtered.filter(p => p.salon_modalidad === 'consignacion');
      const directaItems = filtered.filter(p => p.salon_modalidad === 'directa');

      const sections = [];
      if (consigItems.length) {
        sections.push(
          renderEventSheet(
            'Bebidas a consignación',
            'Lo que queda cerrado se puede devolver al finalizar el evento.',
            consigItems.length,
            consigItems.map(renderProductCard).join(''),
            'text-emerald-800 bg-emerald-50 border-emerald-200'
          )
        );
      }

      if (directaItems.length) {
        sections.push(
          renderEventSheet(
            'Picadas — Venta directa',
            'Se preparan a pedido (sin consignación ni devolución).',
            directaItems.length,
            directaItems.map(renderProductCard).join(''),
            'text-amber-950 bg-amber-100 border-amber-200'
          )
        );
      }

      productsHtml = sections.join('');
    } else {
      const sheetTitle = activeCategory === CONSIG_FILTER
        ? 'Bebidas a consignación'
        : activeCategory === DIRECTA_FILTER
          ? 'Picadas — Venta directa'
          : (activeCategory !== 'Todas' ? activeCategory : 'Resultados de búsqueda');
      productsHtml = renderEventSheet(sheetTitle, '', filtered.length, filtered.map(renderProductCard).join(''));
    }
  }

  listEl.innerHTML = offersHtml + productsHtml;
}

function syncEventOfferControls() {
  document.querySelectorAll('[data-oferta-controls]').forEach(container => {
    const id = container.getAttribute('data-oferta-controls');
    const oferta = eventOffers.find(item => String(item.id) === id);
    if (!oferta) return;

    const nextQty = eventosCartStore.getQuantity(getOfferCartId(oferta.id));
    if (container.dataset.qty === String(nextQty)) return;

    const active = document.activeElement;
    let focusedAction = null;
    if (active && container.contains(active)) {
      if (active.hasAttribute('data-add-oferta')) focusedAction = 'add';
      else if (active.hasAttribute('data-inc-oferta')) focusedAction = 'inc';
      else if (active.hasAttribute('data-dec-oferta')) focusedAction = 'dec';
    }

    container.dataset.qty = String(nextQty);
    container.innerHTML = renderEventOfferControls(oferta);

    if (focusedAction) {
      let target = null;
      if (focusedAction === 'add' || focusedAction === 'inc') {
        const inc = container.querySelector('[data-inc-oferta]');
        target = inc && !inc.disabled ? inc : container.querySelector('[data-dec-oferta]');
      } else if (focusedAction === 'dec') {
        target = container.querySelector('[data-dec-oferta]') || container.querySelector('[data-add-oferta]');
      }
      target?.focus({ preventScroll: true });
    }
  });
}

function syncProductControls() {
  document.querySelectorAll('[data-card-controls]').forEach(container => {
    const id = container.getAttribute('data-card-controls');
    const prod = eventProducts.find(x => String(x.id) === id);
    if (!prod) return;

    const nextQty = eventosCartStore.getQuantity(prod.id);
    if (container.dataset.qty === String(nextQty) && openWeightPickerId !== String(prod.id)) return;

    const active = document.activeElement;
    let focusedAction = null;
    if (active && container.contains(active)) {
      if (active.hasAttribute('data-add-id')) focusedAction = 'add';
      else if (active.hasAttribute('data-inc-id')) focusedAction = 'inc';
      else if (active.hasAttribute('data-dec-id')) focusedAction = 'dec';
    }

    container.dataset.qty = String(nextQty);
    container.innerHTML = renderProductControls(prod);

    if (focusedAction) {
      let target = null;
      if (focusedAction === 'add' || focusedAction === 'inc') {
        target = container.querySelector('[data-inc-id]');
      } else if (focusedAction === 'dec') {
        target = container.querySelector('[data-dec-id]') || container.querySelector('[data-add-id]') || container.querySelector('[data-open-weight]');
      }
      target?.focus({ preventScroll: true });
    }
  });

  syncEventOfferControls();
}

function syncSearchClearButton(value) {
  const clearBtn = document.getElementById('btn-clear-eventos-search');
  if (!clearBtn) return;
  if (value) {
    clearBtn.classList.remove('hidden');
    clearBtn.classList.add('flex');
  } else {
    clearBtn.classList.add('hidden');
    clearBtn.classList.remove('flex');
  }
}

document.addEventListener('click', (e) => {
  if (e.target.closest('#btn-retry-eventos')) {
    loadEventCatalog();
    return;
  }

  if (e.target.closest('#btn-clear-eventos-search')) {
    const searchEl = document.getElementById('eventos-search');
    if (searchEl) searchEl.value = '';
    searchQuery = '';
    syncSearchClearButton('');
    renderProducts();
    searchEl?.focus();
    return;
  }

  if (e.target.closest('[data-reset-eventos]')) {
    searchQuery = '';
    activeCategory = 'Todas';
    const searchEl = document.getElementById('eventos-search');
    if (searchEl) searchEl.value = '';
    syncSearchClearButton('');
    syncActiveFilterPills();
    renderProducts();
    searchEl?.focus();
    return;
  }

  const openWeightBtn = e.target.closest('[data-open-weight]');
  if (openWeightBtn) {
    openWeightPickerId = openWeightBtn.getAttribute('data-open-weight');
    renderProducts();
    return;
  }

  if (e.target.closest('[data-close-weight]')) {
    openWeightPickerId = null;
    renderProducts();
    return;
  }

  const addOfertaBtn = e.target.closest('[data-add-oferta]');
  if (addOfertaBtn) {
    const id = addOfertaBtn.getAttribute('data-add-oferta');
    const oferta = eventOffers.find(item => String(item.id) === id);
    if (oferta) {
      const ok = eventosCartStore.addItem({
        id: getOfferCartId(oferta.id),
        title: oferta.titulo,
        price: Number(oferta.precio_oferta),
        regularPrice: Number(oferta.precio_regular || 0) || null,
        maxStock: oferta.stock_limite || null,
        salonMode: 'oferta'
      }, 1);
      if (!ok) showToast('Alcanzaste el máximo disponible para este pack', true);
    }
    return;
  }

  const incOfertaBtn = e.target.closest('[data-inc-oferta]');
  if (incOfertaBtn) {
    const id = incOfertaBtn.getAttribute('data-inc-oferta');
    if (!eventosCartStore.increment(getOfferCartId(id))) {
      showToast('Alcanzaste el máximo disponible para este pack', true);
    }
    return;
  }

  const decOfertaBtn = e.target.closest('[data-dec-oferta]');
  if (decOfertaBtn) {
    eventosCartStore.decrement(getOfferCartId(decOfertaBtn.getAttribute('data-dec-oferta')));
    return;
  }

  const addWeightBtn = e.target.closest('[data-add-weight]');
  if (addWeightBtn) {
    const id = addWeightBtn.getAttribute('data-add-weight');
    const grams = parseInt(addWeightBtn.getAttribute('data-grams'), 10) || 200;
    const prod = eventProducts.find(x => String(x.id) === id);
    if (prod) {
      openWeightPickerId = null;
      eventosCartStore.addWeightItem({
        id: prod.id,
        title: prod.nombre,
        price: getEventProductPrice(prod),
        salonMode: prod.salon_modalidad
      }, grams);
      renderProducts();
      showToast(`${formatGrams(grams)} de ${prod.nombre} agregados`);
    }
    return;
  }

  const addBtn = e.target.closest('[data-add-id]');
  if (addBtn) {
    const id = addBtn.getAttribute('data-add-id');
    const prod = eventProducts.find(x => String(x.id) === id);
    if (prod) {
      eventosCartStore.addItem({
        id: prod.id,
        title: prod.nombre,
        price: getEventProductPrice(prod),
        unit: prod.unidad,
        salonMode: prod.salon_modalidad
      }, 1);
    }
    return;
  }

  const incBtn = e.target.closest('[data-inc-id]');
  if (incBtn) {
    eventosCartStore.increment(incBtn.getAttribute('data-inc-id'));
    return;
  }

  const decBtn = e.target.closest('[data-dec-id]');
  if (decBtn) {
    eventosCartStore.decrement(decBtn.getAttribute('data-dec-id'));
  }
});

const searchInput = document.getElementById('eventos-search');
if (searchInput) {
  searchInput.addEventListener('input', (e) => {
    const raw = e.target.value;
    syncSearchClearButton(raw.trim());
    const value = raw.toLowerCase().trim();
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      searchQuery = value;
      renderProducts();
    }, 150);
  });
}

initHeader({
  logoHref: '/eventos',
  subtitle: 'Servicio para Salones y Eventos',
  badgeText: 'A Consignación',
  showStoreNav: false,
  showHoursBadge: false,
  inquiryGreeting: '¡Hola! Quería consultar por productos a consignación para un salón / evento.'
});

initFooter({
  showShareCard: false,
  showLocationCard: true,
  showPortalLink: false,
  instagramNotice: 'Atención personalizada para salones y organizadores',
  copyrightText: '© Despensa Quique — Portal para Salones y Eventos'
});

initCartDrawer({
  store: eventosCartStore,
  mode: 'eventos',
  canal: 'eventos',
  itemTypeLabel: 'producto',
  itemTypeLabelPlural: 'productos',
  modalTitle: 'Pedido para Evento',
  modalSubtitle: 'Solicitud a consignación sujeta a coordinación',
  onCartChange: () => syncProductControls()
});

loadEventCatalog();
syncSettings(() => {
  initHeader({
    logoHref: '/eventos',
    subtitle: 'Servicio para Salones y Eventos',
    badgeText: 'A Consignación',
    showStoreNav: false,
    showHoursBadge: false,
    inquiryGreeting: '¡Hola! Quería consultar por productos a consignación para un salón / evento.'
  });
});
