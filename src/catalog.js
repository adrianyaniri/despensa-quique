import { fetchStoreProducts } from './services/products.service.js';
import { fetchOffers, isOfferVisibleIn } from './services/offers.service.js';
import { syncSettings } from './services/settings.service.js';
import { openInquiryViaWhatsApp } from './services/whatsapp.service.js';
import { cartStore, getOfferCartId, formatGrams, getItemSubtotal } from './state/cart.state.js';
import { formatPrice, formatVigencia, calculateDiscountPercent, calculateSavings } from './utils/formatters.js';
import { escapeHtml } from './utils/html.js';
import { showToast, initCartDrawer, initHeader, initFooter } from './components/index.js';
import { CONFIG } from './config.js';

let allProducts = [];
let catalogOffers = [];
let activeCategory = 'Todas';
let searchQuery = '';
let openWeightPickerId = null;
let searchTimer = null;
let deferredInstallPrompt = null;

const OFFERS_FILTER = '__ofertas__';
const WEIGHT_PRESETS = [100, 200, 250, 500, 1000];

const CAT_ICONS = {
  flame: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>`,
  tag: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".75" fill="currentColor" stroke="none"/></svg>`,
  clock: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`,
  scale: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="M7 21h10"/><path d="M12 3v18"/><path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"/></svg>`,
  repeat: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>`,
  searchOff: `<svg class="w-7 h-7 text-muted mx-auto" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/><path d="M8.5 11h5"/></svg>`,
  check: `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>`,
  close: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>`,
  arrowRight: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>`
};

function renderSkeletonCards() {
  return `
    <div class="rounded-2xl border border-line bg-white shadow-2xs overflow-hidden animate-pulse" aria-label="Cargando catálogo">
      <div class="px-4 sm:px-5 py-3 bg-surface-warm/80 border-b border-line flex items-center justify-between">
        <div class="h-3.5 w-28 rounded bg-line"></div>
        <div class="h-3.5 w-14 rounded bg-line"></div>
      </div>
      <div class="divide-y divide-line">
        ${Array.from({ length: 6 }).map(() => `
          <div class="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-4">
            <div class="space-y-2 flex-1">
              <div class="h-4 w-48 max-w-[70%] rounded bg-surface-warm"></div>
              <div class="h-3 w-36 max-w-[50%] rounded bg-surface-warm"></div>
            </div>
            <div class="flex items-center gap-4 shrink-0">
              <div class="h-4 w-16 rounded bg-tan-light"></div>
              <div class="h-11 w-24 rounded-xl bg-surface-warm"></div>
            </div>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

export async function loadCatalog() {
  const listEl = document.getElementById('lista');
  if (listEl) {
    listEl.innerHTML = renderSkeletonCards();
  }

  try {
    const [products, rawOffers] = await Promise.all([
      fetchStoreProducts(),
      fetchOffers().catch(() => [])
    ]);
    allProducts = products.filter(p => p.disponible !== false);
    catalogOffers = rawOffers.filter(o => isOfferVisibleIn(o, 'catalogo'));

    const urlCat = typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('cat')
      : null;
    if (urlCat) {
      const normalized = urlCat.trim().toLowerCase();
      if (normalized === 'ofertas' || normalized === OFFERS_FILTER) {
        activeCategory = OFFERS_FILTER;
      } else {
        const matched = allProducts.find(
          p => p.categoria && p.categoria.toLowerCase() === normalized
        );
        if (matched) activeCategory = matched.categoria;
      }
    }

    if (activeCategory === OFFERS_FILTER && !catalogOffers.length) {
      activeCategory = 'Todas';
    }
    renderFilters();
    renderProducts();
  } catch (err) {
    console.error('Catalog load failed:', err);
    if (listEl) {
      listEl.innerHTML = `
        <div class="p-8 text-center bg-white rounded-3xl border border-line space-y-3 shadow-2xs" role="alert">
          <p class="text-sm font-bold text-ink">No pudimos cargar el catálogo</p>
          <p class="text-xs text-muted">Verificá tu conexión e intentá nuevamente.</p>
          <button id="btn-retry-catalog" type="button"
            class="inline-flex items-center justify-center rounded-xl bg-espresso hover:bg-curtain active:scale-95 text-white min-h-11 px-5 text-xs font-bold cursor-pointer transition-all">
            Reintentar
          </button>
        </div>`;
    }
  }
}

function getFilterPillClass(isSelected, isOffers) {
  if (isSelected) {
    return 'bg-espresso text-white border border-espresso shadow-2xs';
  }
  if (isOffers) {
    return 'bg-amber-50 hover:bg-amber-100 text-amber-950 border border-amber-200';
  }
  return 'bg-white hover:bg-surface-warm text-ink border border-line';
}

function syncActiveFilterPills() {
  const filtersEl = document.getElementById('filters');
  if (filtersEl) {
    filtersEl.querySelectorAll('.cat-pill').forEach(btn => {
      const catKey = btn.getAttribute('data-cat');
      const isSelected = catKey === activeCategory;
      const isOffers = catKey === OFFERS_FILTER;
      btn.setAttribute('aria-pressed', String(isSelected));
      btn.className = `cat-pill shrink-0 rounded-full inline-flex items-center gap-2 min-h-11 px-4 text-xs sm:text-sm font-semibold transition-all cursor-pointer ${getFilterPillClass(isSelected, isOffers)}`;
      const badge = btn.querySelector('.cat-count');
      if (badge) {
        badge.className = `cat-count text-xs font-bold tabular-nums rounded-full px-2 py-0.5 ${
          isSelected
            ? 'bg-white/15 text-tan-hover'
            : 'bg-surface-warm text-muted'
        }`;
      }
    });
  }
}

function renderFilters() {
  const filtersEl = document.getElementById('filters');
  if (!filtersEl) return;

  const countsByCategory = new Map();
  for (const p of allProducts) {
    if (!p.categoria) continue;
    countsByCategory.set(p.categoria, (countsByCategory.get(p.categoria) || 0) + 1);
  }

  const categories = Array.from(countsByCategory.keys());
  const filterItems = [
    { key: 'Todas', label: 'Todas', count: allProducts.length, isOffers: false },
    ...(catalogOffers.length ? [{ key: OFFERS_FILTER, label: 'Ofertas', count: catalogOffers.length, isOffers: true }] : []),
    ...categories.map(cat => ({ key: cat, label: cat, count: countsByCategory.get(cat), isOffers: false }))
  ];

  filtersEl.innerHTML = filterItems.map(({ key, label, count, isOffers }) => {
    const safeKey = escapeHtml(key);
    const safeLabel = escapeHtml(label);
    const isSelected = key === activeCategory;
    return `
      <button type="button" data-cat="${safeKey}" aria-pressed="${isSelected}"
        class="cat-pill shrink-0 rounded-full inline-flex items-center gap-2 min-h-11 px-4 text-xs sm:text-sm font-semibold transition-all cursor-pointer ${getFilterPillClass(isSelected, isOffers)}">
        <span class="inline-flex items-center gap-1.5">
          ${isOffers ? CAT_ICONS.flame : ''}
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

function renderCatalogOfferControls(o) {
  const inCart = cartStore.getQuantity(getOfferCartId(o.id));
  const maxStock = o.stock_limite || 99;
  const safeId = escapeHtml(o.id);
  const safeTitle = escapeHtml(o.titulo);

  if (inCart === 0) {
    return `
      <button type="button" data-add-oferta="${safeId}"
        class="btn-add-item rounded-xl bg-espresso hover:bg-curtain active:scale-95 text-white min-h-11 px-4 text-xs font-bold transition-all flex items-center gap-1.5 shadow-2xs cursor-pointer">
        <span class="text-sm text-tan leading-none">+</span>
        <span>Agregar</span>
      </button>
    `;
  }

  return `
    <div class="flex items-center gap-1.5 bg-surface-warm rounded-xl p-1 border border-line">
      <button type="button" data-dec-oferta="${safeId}" aria-label="Quitar un combo de ${safeTitle}"
        class="size-11 rounded-lg bg-white shadow-2xs flex items-center justify-center font-bold text-[1rem] text-espresso active:scale-90 cursor-pointer">
        −
      </button>
      <span class="text-sm font-extrabold text-ink min-w-6 text-center tabular-nums" aria-live="polite">${inCart}</span>
      <button type="button" data-inc-oferta="${safeId}" aria-label="Agregar otro combo de ${safeTitle}" ${inCart >= maxStock ? 'disabled class="size-11 rounded-lg bg-stone-200 text-muted flex items-center justify-center font-bold text-[1rem] cursor-not-allowed"' : 'class="size-11 rounded-lg bg-white shadow-2xs flex items-center justify-center font-bold text-[1rem] text-espresso active:scale-90 cursor-pointer"'}>
        +
      </button>
    </div>
  `;
}

function renderCatalogOfferCard(o) {
  const inCart = cartStore.getQuantity(getOfferCartId(o.id));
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
          ${pct ? `
            <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-espresso text-tan uppercase tracking-tight tabular-nums">
              ${CAT_ICONS.flame}
              <span>-${pct}% OFF</span>
            </span>
          ` : `
            <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-amber-100 text-amber-950 uppercase tracking-tight">
              ${CAT_ICONS.tag}
              <span>Promo</span>
            </span>
          `}
          ${o.stock_limite ? `
            <span class="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold tabular-nums ${
              o.stock_limite < 5
                ? 'bg-rose-100 text-rose-800'
                : 'bg-surface-warm text-espresso'
            }">
              ${o.stock_limite < 5 ? 'Últimas ' + escapeHtml(o.stock_limite) : 'Quedan ' + escapeHtml(o.stock_limite)}
            </span>
          ` : ''}
          ${vigenciaInfo ? `
            <span class="inline-flex items-center gap-1 text-xs font-semibold tabular-nums ${vigenciaInfo.urgent ? 'text-amber-900 font-bold' : 'text-muted'}">
              ${CAT_ICONS.clock}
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
          ${renderCatalogOfferControls(o)}
        </div>
      </div>
    </article>
  `;
}

function updateCatalogCount(offersCount, productsCount) {
  const countEl = document.getElementById('catalog-count');
  if (!countEl) return;
  const total = offersCount + productsCount;
  if (total === 0) {
    countEl.textContent = 'Sin coincidencias';
    return;
  }
  countEl.textContent = `${total} ${total === 1 ? 'opción disponible' : 'opciones disponibles'}`;
}

function renderLedgerSheet(title, count, rowsHtml) {
  return `
    <section class="rounded-2xl border border-line bg-white shadow-2xs overflow-hidden">
      <div class="px-4 sm:px-5 py-3 bg-surface-warm/80 border-b border-line flex items-center justify-between gap-2">
        <h2 class="text-xs font-extrabold uppercase tracking-[0.12em] text-tan-ink">${escapeHtml(title)}</h2>
        <span class="text-xs font-bold text-muted tabular-nums">${count} ${count === 1 ? 'ítem' : 'ítems'}</span>
      </div>
      <div class="divide-y divide-line">
        ${rowsHtml}
      </div>
    </section>
  `;
}

function renderProducts() {
  const listEl = document.getElementById('lista');
  if (!listEl) return;

  const now = new Date();
  const liveOffers = catalogOffers.filter(o => isOfferVisibleIn(o, 'catalogo', now));
  const matchingOffers = (activeCategory === 'Todas' || activeCategory === OFFERS_FILTER)
    ? liveOffers.filter(o => {
        if (!searchQuery) return true;
        return ((o.titulo || '') + ' ' + (o.descripcion || '')).toLowerCase().includes(searchQuery);
      })
    : [];

  const filtered = activeCategory === OFFERS_FILTER
    ? []
    : allProducts
        .filter(p => {
          if (p.disponible === false) return false;
          const matchCat = activeCategory === 'Todas' || p.categoria === activeCategory;
          const matchQuery = ((p.nombre || '') + ' ' + (p.descripcion || '') + ' ' + (p.categoria || '')).toLowerCase().includes(searchQuery);
          return matchCat && matchQuery;
        });

  updateCatalogCount(matchingOffers.length, filtered.length);

  const lastOrder = cartStore.getTotalCount() === 0 ? cartStore.getLastOrder() : null;
  const repeatHtml = lastOrder ? `
    <div class="px-4 sm:px-5 py-3.5 rounded-2xl bg-white border border-line flex items-center justify-between gap-3 shadow-2xs">
      <div class="min-w-0">
        <p class="text-xs sm:text-sm font-extrabold text-espresso">¿Querés repetir tu último pedido?</p>
        <p class="text-xs text-muted truncate tabular-nums">${lastOrder.items.length} ítem(s) · ${formatPrice(lastOrder.total)}</p>
      </div>
      <button type="button" data-repeat-last-order
        class="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-surface-warm hover:bg-tan-light border border-line text-espresso min-h-11 px-4 text-xs font-bold cursor-pointer transition-all">
        ${CAT_ICONS.repeat}
        <span>Cargar</span>
      </button>
    </div>
  ` : '';

  if (!matchingOffers.length && !filtered.length) {
    listEl.innerHTML = repeatHtml + `
      <div class="py-12 px-4 text-center text-muted bg-white rounded-3xl border border-line space-y-3 shadow-2xs">
        ${CAT_ICONS.searchOff}
        <p class="text-sm font-bold text-espresso">No encontramos productos</p>
        <p class="text-xs text-muted">Probá con otra palabra o limpiá los filtros activos.</p>
        <div class="pt-1">
          <button type="button" data-reset-filters
            class="inline-flex items-center justify-center rounded-xl bg-surface-warm hover:bg-tan-light active:scale-95 text-espresso border border-line min-h-11 px-5 text-xs font-bold transition-all cursor-pointer">
            Limpiar filtros
          </button>
        </div>
      </div>`;
    return;
  }

  const offersHtml = matchingOffers.length ? `
    <section class="rounded-2xl border border-amber-300/80 bg-white shadow-2xs overflow-hidden" aria-label="Combos y Ofertas">
      <div class="px-4 sm:px-5 py-3 bg-amber-50/70 border-b border-amber-200/80 flex items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <span class="text-tan-ink">${CAT_ICONS.flame}</span>
          <h2 class="text-xs font-extrabold uppercase tracking-[0.12em] text-espresso">Combos y Ofertas</h2>
          <span class="text-xs font-bold text-amber-950 bg-amber-100 rounded-full px-2 py-0.5 tabular-nums">${matchingOffers.length}</span>
        </div>
        ${activeCategory !== OFFERS_FILTER ? `
          <a href="/ofertas" class="inline-flex items-center gap-1 text-xs font-bold text-tan-ink hover:text-espresso underline underline-offset-4">
            <span>Ver en /ofertas</span>
            ${CAT_ICONS.arrowRight}
          </a>
        ` : ''}
      </div>
      <div class="divide-y divide-line">
        ${matchingOffers.map(renderCatalogOfferCard).join('')}
      </div>
    </section>
  ` : '';

  let productsHtml = '';
  if (filtered.length) {
    if (activeCategory === 'Todas' && !searchQuery) {
      const grouped = {};
      filtered.forEach(p => {
        const cat = p.categoria || 'Varios';
        if (!grouped[cat]) grouped[cat] = [];
        grouped[cat].push(p);
      });

      productsHtml = Object.entries(grouped)
        .map(([category, items]) => renderLedgerSheet(category, items.length, items.map(renderProductCard).join('')))
        .join('');
    } else {
      const sheetTitle = activeCategory !== 'Todas' ? activeCategory : 'Resultados de búsqueda';
      productsHtml = renderLedgerSheet(sheetTitle, filtered.length, filtered.map(renderProductCard).join(''));
    }
  }

  listEl.innerHTML = repeatHtml + offersHtml + productsHtml;
}

function renderWeightPicker(p) {
  const safeId = escapeHtml(p.id);
  const safeName = escapeHtml(p.nombre);
  return `
    <div class="flex flex-wrap items-center justify-end gap-1.5" role="group" aria-label="Elegir peso para ${safeName}">
      ${WEIGHT_PRESETS.map(g => `
        <button type="button" data-add-weight="${safeId}" data-grams="${g}"
          class="rounded-xl bg-amber-50 hover:bg-amber-100 active:scale-95 text-amber-950 border border-amber-300 min-h-11 px-3 text-xs font-extrabold transition-all cursor-pointer tabular-nums">
          ${formatGrams(g)}
        </button>
      `).join('')}
      <button type="button" data-close-weight="${safeId}" aria-label="Cerrar selector de peso"
        class="rounded-xl bg-surface-warm hover:bg-tan-light text-espresso border border-line size-11 inline-flex items-center justify-center cursor-pointer">
        ${CAT_ICONS.close}
      </button>
    </div>
  `;
}

function renderProductControls(p) {
  const isAvailable = p.disponible !== false;
  const inCart = cartStore.getQuantity(p.id);
  const isKg = p.unidad === 'kg';
  const safeId = escapeHtml(p.id);
  const safeName = escapeHtml(p.nombre);

  if (!isAvailable) {
    return `
      <button disabled class="rounded-xl bg-surface-warm text-muted border border-line min-h-11 px-3.5 text-xs font-bold cursor-not-allowed">
        Agotado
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
        ${CAT_ICONS.scale}
        <span>Elegir peso</span>
      </button>
    `;
  }

  if (inCart === 0) {
    return `
      <button type="button" data-add-id="${safeId}"
        class="btn-add-item rounded-xl bg-surface-warm hover:bg-tan-light active:scale-95 text-espresso border border-line min-h-11 px-4 text-xs font-bold transition-all flex items-center gap-1.5 shadow-2xs cursor-pointer">
        <span class="text-sm text-tan-ink leading-none">+</span>
        <span>Agregar</span>
      </button>
    `;
  }

  const displayQty = isKg ? formatGrams(inCart) : String(inCart);
  return `
    <div class="flex items-center gap-1.5 bg-surface-warm rounded-xl p-1 border border-line">
      <button type="button" data-dec-id="${safeId}" aria-label="Quitar ${isKg ? '100 g de ' : 'uno de '}${safeName}"
        class="size-11 rounded-lg bg-white shadow-2xs flex items-center justify-center font-bold text-[1rem] text-espresso active:scale-90 cursor-pointer">
        −
      </button>
      <span class="text-xs sm:text-sm font-extrabold text-ink min-w-10 text-center tabular-nums" aria-live="polite">${displayQty}</span>
      <button type="button" data-inc-id="${safeId}" aria-label="Agregar ${isKg ? '100 g más de ' : 'uno más de '}${safeName}"
        class="size-11 rounded-lg bg-white shadow-2xs flex items-center justify-center font-bold text-[1rem] text-espresso active:scale-90 cursor-pointer">
        +
      </button>
    </div>
  `;
}

function renderProductCard(p) {
  const isAvailable = p.disponible !== false;
  const isKg = p.unidad === 'kg';
  const inCart = cartStore.getQuantity(p.id);
  const cartItem = cartStore.getItem(p.id);
  const safeId = escapeHtml(p.id);
  const safeName = escapeHtml(p.nombre);
  const safeDesc = escapeHtml(p.descripcion);
  const isPickerOpen = isKg && inCart === 0 && openWeightPickerId === String(p.id);

  return `
    <div class="catalog-card px-4 sm:px-5 py-3.5 ${
      isAvailable ? 'hover:bg-base/40' : 'bg-surface-warm/60'
    } transition-colors flex ${isPickerOpen ? 'flex-col sm:flex-row sm:items-center' : 'items-center'} justify-between gap-3">
      <div class="min-w-0 flex-1">
        <div class="flex items-center gap-2 flex-wrap">
          <span class="font-bold text-sm sm:text-[1rem] ${isAvailable ? 'text-ink' : 'text-muted'} leading-snug break-words">${safeName}</span>
          ${!isAvailable ? '<span class="px-2 py-0.5 rounded bg-stone-200 text-stone-700 text-xs font-bold">Sin stock</span>' : ''}
        </div>
        ${safeDesc ? `<p class="text-xs text-muted mt-0.5 leading-relaxed line-clamp-2 break-words">${safeDesc}</p>` : ''}
      </div>

      <div class="shrink-0 flex ${isPickerOpen ? 'flex-col items-end gap-2' : 'items-center gap-3 sm:gap-5'}">
        <div class="flex items-baseline gap-1.5 flex-wrap justify-end">
          <p class="text-sm sm:text-[1rem] font-extrabold ${isAvailable ? 'text-espresso' : 'text-muted line-through'} tabular-nums">${formatPrice(p.precio)}${isKg ? '<span class="text-xs font-semibold text-muted"> /kg</span>' : ''}</p>
          ${cartItem && isKg ? `<span class="text-xs font-bold text-emerald-700 tabular-nums">· ${formatPrice(getItemSubtotal(cartItem))}</span>` : ''}
        </div>

        <div class="shrink-0 flex items-center" data-card-controls="${safeId}" data-qty="${inCart}">
          ${renderProductControls(p)}
        </div>
      </div>
    </div>
  `;
}

function syncCatalogOfferControls() {
  document.querySelectorAll('[data-oferta-controls]').forEach(container => {
    const id = container.getAttribute('data-oferta-controls');
    const oferta = catalogOffers.find(item => String(item.id) === id);
    if (!oferta) return;

    const nextQty = cartStore.getQuantity(getOfferCartId(oferta.id));
    if (container.dataset.qty === String(nextQty)) return;

    const active = document.activeElement;
    let focusedAction = null;
    if (active && container.contains(active)) {
      if (active.hasAttribute('data-add-oferta')) focusedAction = 'add';
      else if (active.hasAttribute('data-inc-oferta')) focusedAction = 'inc';
      else if (active.hasAttribute('data-dec-oferta')) focusedAction = 'dec';
    }

    container.dataset.qty = String(nextQty);
    container.innerHTML = renderCatalogOfferControls(oferta);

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
    const prod = allProducts.find(x => String(x.id) === id);
    if (!prod) return;

    const nextQty = cartStore.getQuantity(prod.id);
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

    const card = container.closest('.catalog-card');
    if (card && prod.unidad === 'kg') {
      const subtotalTag = card.querySelector('.text-emerald-700');
      const cartItem = cartStore.getItem(prod.id);
      if (cartItem && !subtotalTag) {
        const priceRow = card.querySelector('.tabular-nums')?.parentElement;
        if (priceRow) {
          const span = document.createElement('span');
          span.className = 'text-xs font-bold text-emerald-700 tabular-nums';
          span.textContent = `· ${formatPrice(getItemSubtotal(cartItem))}`;
          priceRow.appendChild(span);
        }
      } else if (cartItem && subtotalTag) {
        subtotalTag.textContent = `· ${formatPrice(getItemSubtotal(cartItem))}`;
      } else if (!cartItem && subtotalTag) {
        subtotalTag.remove();
      }
    }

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

  syncCatalogOfferControls();
}

function syncSearchClearButton(value) {
  const clearBtn = document.getElementById('btn-clear-search');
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
  const retryBtn = e.target.closest('#btn-retry-catalog');
  if (retryBtn) {
    loadCatalog();
    return;
  }

  const clearSearchBtn = e.target.closest('#btn-clear-search');
  if (clearSearchBtn) {
    const searchEl = document.getElementById('search');
    if (searchEl) searchEl.value = '';
    searchQuery = '';
    syncSearchClearButton('');
    renderProducts();
    searchEl?.focus();
    return;
  }

  const repeatBtn = e.target.closest('[data-repeat-last-order]');
  if (repeatBtn) {
    if (cartStore.restoreLastOrder()) {
      showToast('Último pedido cargado');
      renderProducts();
    }
    return;
  }

  const resetBtn = e.target.closest('[data-reset-filters]');
  if (resetBtn) {
    searchQuery = '';
    activeCategory = 'Todas';
    const searchEl = document.getElementById('search');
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

  const closeWeightBtn = e.target.closest('[data-close-weight]');
  if (closeWeightBtn) {
    openWeightPickerId = null;
    renderProducts();
    return;
  }

  const addWeightBtn = e.target.closest('[data-add-weight]');
  if (addWeightBtn) {
    const id = addWeightBtn.getAttribute('data-add-weight');
    const grams = parseInt(addWeightBtn.getAttribute('data-grams'), 10) || 200;
    const prod = allProducts.find(x => String(x.id) === id);
    if (prod) {
      openWeightPickerId = null;
      cartStore.addWeightItem({
        id: prod.id,
        title: prod.nombre,
        price: prod.precio
      }, grams);
      renderProducts();
      showToast(`${formatGrams(grams)} de ${prod.nombre} agregados`);
    }
    return;
  }

  const addOfferBtn = e.target.closest('[data-add-oferta]');
  if (addOfferBtn) {
    const id = addOfferBtn.getAttribute('data-add-oferta');
    const oferta = catalogOffers.find(item => String(item.id) === id);
    if (oferta) {
      const ok = cartStore.addItem({
        id: getOfferCartId(oferta.id),
        title: oferta.titulo,
        price: oferta.precio_oferta,
        regularPrice: oferta.precio_regular,
        maxStock: oferta.stock_limite
      }, 1);
      if (ok) showToast('Promo agregada al pedido');
    }
    return;
  }

  const incOfferBtn = e.target.closest('[data-inc-oferta]');
  if (incOfferBtn) {
    const id = incOfferBtn.getAttribute('data-inc-oferta');
    const ok = cartStore.increment(getOfferCartId(id));
    if (!ok) showToast('Alcanzaste el máximo disponible para este combo', true);
    return;
  }

  const decOfferBtn = e.target.closest('[data-dec-oferta]');
  if (decOfferBtn) {
    const id = decOfferBtn.getAttribute('data-dec-oferta');
    cartStore.decrement(getOfferCartId(id));
    return;
  }

  const addBtn = e.target.closest('[data-add-id]');
  if (addBtn) {
    const id = addBtn.getAttribute('data-add-id');
    const prod = allProducts.find(x => String(x.id) === id);
    if (prod) {
      cartStore.addItem({
        id: prod.id,
        title: prod.nombre,
        price: prod.precio,
        unit: prod.unidad
      }, 1);
    }
    return;
  }

  const incBtn = e.target.closest('[data-inc-id]');
  if (incBtn) {
    const id = incBtn.getAttribute('data-inc-id');
    cartStore.increment(id);
    return;
  }

  const decBtn = e.target.closest('[data-dec-id]');
  if (decBtn) {
    const id = decBtn.getAttribute('data-dec-id');
    cartStore.decrement(id);
    return;
  }

  const waInquiryBtn = e.target.closest('.btn-wa-inquiry');
  if (waInquiryBtn && !waInquiryBtn.getAttribute('href')) {
    openInquiryViaWhatsApp();
    return;
  }

  const shareBtn = e.target.closest('.btn-share-trigger');
  if (shareBtn) {
    shareCatalog();
  }
});

const searchInput = document.getElementById('search');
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

function syncNetworkStatus() {
  const banner = document.getElementById('offline-banner');
  if (!banner) return;
  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  banner.classList.toggle('hidden', !isOffline);
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', syncNetworkStatus);
  window.addEventListener('offline', syncNetworkStatus);
  syncNetworkStatus();

  const installBtn = document.getElementById('btn-pwa-install');
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    if (installBtn) {
      installBtn.classList.remove('hidden');
      installBtn.classList.add('inline-flex');
    }
  });

  installBtn?.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    try {
      await deferredInstallPrompt.userChoice;
    } catch {}
    deferredInstallPrompt = null;
    installBtn.classList.add('hidden');
    installBtn.classList.remove('inline-flex');
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    if (installBtn) {
      installBtn.classList.add('hidden');
      installBtn.classList.remove('inline-flex');
    }
    showToast('Despensa Quique instalada');
  });
}

async function shareCatalog() {
  const shareData = {
    title: `${CONFIG.NEGOCIO} — Catálogo`,
    text: `Mirá los precios actualizados y hacé tu pedido en ${CONFIG.NEGOCIO}:`,
    url: CONFIG.CATALOGO_URL || window.location.href
  };

  if (navigator.share) {
    try {
      await navigator.share(shareData);
      showToast('Catálogo compartido');
    } catch (e) {}
  } else {
    try {
      await navigator.clipboard.writeText(shareData.url);
      showToast('Enlace del catálogo copiado');
    } catch (e) {
      showToast('Copiá el enlace: ' + shareData.url);
    }
  }
}

initHeader({
  logoHref: '/',
  subtitle: 'Fiambres · Picadas · Bebidas',
  activeNav: 'catalogo'
});

initFooter({
  showShareCard: true,
  instagramNotice: 'Seguinos para ver novedades y ofertas diarias'
});

initCartDrawer({
  store: cartStore,
  mode: 'tienda',
  canal: 'tienda',
  itemTypeLabel: 'producto',
  itemTypeLabelPlural: 'productos',
  modalTitle: 'Tu Pedido',
  modalSubtitle: 'Revisá los productos antes de enviar',
  onCartChange: () => syncProductControls()
});

loadCatalog();
syncSettings(() => {
  initHeader({
    logoHref: '/',
    subtitle: 'Fiambres · Picadas · Bebidas',
    activeNav: 'catalogo'
  });
});
