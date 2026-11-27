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
let hideOutOfStock = false;
let openWeightPickerId = null;
let searchTimer = null;

const OFFERS_FILTER = '__ofertas__';
const WEIGHT_PRESETS = [100, 200, 250, 500, 1000];

export async function loadCatalog() {
  const listEl = document.getElementById('lista');
  if (listEl) {
    listEl.innerHTML = `
      <div class="py-12 text-center">
        <div class="inline-block w-6 h-6 border-2 border-ink border-t-transparent rounded-full animate-spin"></div>
        <p class="text-xs text-muted mt-2">Cargando catálogo...</p>
      </div>`;
  }

  try {
    const [products, rawOffers] = await Promise.all([
      fetchStoreProducts(),
      fetchOffers().catch(() => [])
    ]);
    allProducts = products;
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
            class="inline-flex items-center justify-center rounded-xl bg-espresso hover:bg-stone-900 active:scale-95 text-white min-h-11 px-5 text-xs font-bold cursor-pointer transition-all">
            Reintentar
          </button>
        </div>`;
    }
  }
}

function getFilterPillClass(isSelected, isOffers) {
  if (isSelected) return 'bg-espresso text-white shadow-xs';
  if (isOffers) return 'bg-amber-50 hover:bg-amber-100 text-amber-950 border border-amber-200';
  return 'bg-stone-100 hover:bg-stone-200 text-stone-700';
}

function syncActiveFilterPills() {
  const filtersEl = document.getElementById('filters');
  if (!filtersEl) return;

  filtersEl.querySelectorAll('.cat-pill').forEach(btn => {
    const catKey = btn.getAttribute('data-cat');
    const isSelected = catKey === activeCategory;
    const isOffers = catKey === OFFERS_FILTER;
    btn.setAttribute('aria-pressed', String(isSelected));
    btn.className = `cat-pill shrink-0 rounded-full inline-flex items-center min-h-11 px-4 text-sm font-semibold transition-all cursor-pointer ${getFilterPillClass(isSelected, isOffers)}`;
  });

  const stockToggleBtn = filtersEl.querySelector('[data-toggle-stock]');
  if (stockToggleBtn) {
    stockToggleBtn.setAttribute('aria-pressed', String(hideOutOfStock));
    stockToggleBtn.className = `shrink-0 rounded-full inline-flex items-center min-h-11 px-3.5 text-xs font-bold border transition-all cursor-pointer ${
      hideOutOfStock
        ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
        : 'bg-white text-stone-600 border-line hover:bg-stone-50'
    }`;
  }
}

function renderFilters() {
  const filtersEl = document.getElementById('filters');
  if (!filtersEl) return;

  const categories = [...new Set(allProducts.map(p => p.categoria).filter(Boolean))];
  const hasOutOfStock = allProducts.some(p => p.disponible === false);
  const filterItems = [
    { key: 'Todas', label: 'Todas', isOffers: false },
    ...(catalogOffers.length ? [{ key: OFFERS_FILTER, label: '🔥 Ofertas', isOffers: true }] : []),
    ...categories.map(cat => ({ key: cat, label: cat, isOffers: false }))
  ];

  filtersEl.innerHTML = filterItems.map(({ key, label, isOffers }) => {
    const safeKey = escapeHtml(key);
    const safeLabel = escapeHtml(label);
    const isSelected = key === activeCategory;
    return `
      <button type="button" data-cat="${safeKey}" aria-pressed="${isSelected}" class="cat-pill shrink-0 rounded-full inline-flex items-center min-h-11 px-4 text-sm font-semibold transition-all cursor-pointer ${getFilterPillClass(isSelected, isOffers)}">
        ${safeLabel}
      </button>
    `;
  }).join('') + (hasOutOfStock ? `
    <button type="button" data-toggle-stock aria-pressed="${hideOutOfStock}"
      class="shrink-0 rounded-full inline-flex items-center min-h-11 px-3.5 text-xs font-bold border transition-all cursor-pointer ${
        hideOutOfStock
          ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
          : 'bg-white text-stone-600 border-line hover:bg-stone-50'
      }">
      ${hideOutOfStock ? '✓ Solo en stock' : 'Ocultar agotados'}
    </button>
  ` : '');

  filtersEl.querySelectorAll('.cat-pill').forEach(btn => {
    btn.addEventListener('click', () => {
      activeCategory = btn.getAttribute('data-cat');
      syncActiveFilterPills();
      renderProducts();
    });
  });

  filtersEl.querySelector('[data-toggle-stock]')?.addEventListener('click', () => {
    hideOutOfStock = !hideOutOfStock;
    syncActiveFilterPills();
    renderProducts();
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
        class="btn-add-item rounded-xl bg-espresso hover:bg-stone-900 active:scale-95 text-white min-h-11 px-4 text-xs font-bold transition-all flex items-center gap-1 shadow-2xs cursor-pointer">
        <span class="text-sm text-tan leading-none">+</span>
        <span>Agregar</span>
      </button>
    `;
  }

  return `
    <div class="flex items-center gap-2 bg-stone-100 rounded-xl p-1 border border-stone-200">
      <button type="button" data-dec-oferta="${safeId}" aria-label="Quitar un combo de ${safeTitle}"
        class="size-11 rounded-lg bg-white shadow-2xs flex items-center justify-center font-bold text-base text-stone-700 active:scale-90 cursor-pointer">
        −
      </button>
      <span class="text-sm font-extrabold text-ink min-w-5 text-center tabular-nums" aria-live="polite">${inCart}</span>
      <button type="button" data-inc-oferta="${safeId}" aria-label="Agregar otro combo de ${safeTitle}" ${inCart >= maxStock ? 'disabled class="size-11 rounded-lg bg-stone-200 text-muted flex items-center justify-center font-bold text-base cursor-not-allowed"' : 'class="size-11 rounded-lg bg-white shadow-2xs flex items-center justify-center font-bold text-base text-stone-700 active:scale-90 cursor-pointer"'}>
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
    <article class="p-4 rounded-2xl border border-amber-300/80 bg-white shadow-2xs hover:shadow-xs transition-all flex items-center justify-between gap-3">
      <div class="min-w-0 flex-1 space-y-1">
        <div class="flex items-center gap-1.5 flex-wrap">
          ${pct ? `
            <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-black bg-espresso text-tan uppercase tracking-tight">
              🔥 -${pct}% OFF
            </span>
          ` : `
            <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-black bg-amber-100 text-amber-950 uppercase tracking-tight">
              ⭐ Promo
            </span>
          `}
          ${o.stock_limite ? `
            <span class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold ${
              o.stock_limite < 5
                ? 'bg-rose-100 text-rose-700'
                : 'bg-stone-100 text-stone-700'
            }">
              ${o.stock_limite < 5 ? '¡Últimas ' + escapeHtml(o.stock_limite) + '!' : 'Quedan ' + escapeHtml(o.stock_limite)}
            </span>
          ` : ''}
          ${vigenciaInfo ? `
            <span class="text-[11px] font-semibold ${vigenciaInfo.urgent ? 'text-amber-800 font-bold' : 'text-muted'}">
              ⏰ ${escapeHtml(vigenciaInfo.label)}
            </span>
          ` : ''}
        </div>

        <h3 class="font-extrabold text-sm text-espresso leading-snug break-words">${safeTitle}</h3>
        ${safeDesc ? `<p class="text-xs text-muted leading-relaxed line-clamp-2 break-words">${safeDesc}</p>` : ''}

        <div class="flex items-baseline gap-2 flex-wrap pt-0.5">
          <span class="text-sm sm:text-base font-black text-espresso tabular-nums">${formatPrice(o.precio_oferta)}</span>
          ${o.precio_regular ? `<span class="text-xs text-muted line-through tabular-nums">${formatPrice(o.precio_regular)}</span>` : ''}
          ${ahorro > 0 ? `<span class="text-xs font-bold text-emerald-700 tabular-nums">Ahorrás ${formatPrice(ahorro)}</span>` : ''}
        </div>
      </div>

      <div class="shrink-0 flex items-center" data-oferta-controls="${safeId}" data-qty="${inCart}">
        ${renderCatalogOfferControls(o)}
      </div>
    </article>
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
          if (hideOutOfStock && p.disponible === false) return false;
          const matchCat = activeCategory === 'Todas' || p.categoria === activeCategory;
          const matchQuery = ((p.nombre || '') + ' ' + (p.descripcion || '') + ' ' + (p.categoria || '')).toLowerCase().includes(searchQuery);
          return matchCat && matchQuery;
        })
        .sort((a, b) => Number(b.disponible !== false) - Number(a.disponible !== false));

  const lastOrder = cartStore.getTotalCount() === 0 ? cartStore.getLastOrder() : null;
  const repeatHtml = lastOrder ? `
    <div class="p-3.5 rounded-2xl bg-white border border-line flex items-center justify-between gap-3 shadow-2xs">
      <div class="min-w-0">
        <p class="text-xs font-extrabold text-espresso">¿Querés repetir tu último pedido?</p>
        <p class="text-[11px] text-muted truncate">${lastOrder.items.length} ítem(s) · ${formatPrice(lastOrder.total)}</p>
      </div>
      <button type="button" data-repeat-last-order
        class="shrink-0 rounded-xl bg-stone-100 hover:bg-stone-200 border border-line text-espresso min-h-11 px-3.5 text-xs font-bold cursor-pointer transition-all">
        🔄 Cargar
      </button>
    </div>
  ` : '';

  if (!matchingOffers.length && !filtered.length) {
    listEl.innerHTML = repeatHtml + `
      <div class="py-12 px-4 text-center text-muted bg-white rounded-3xl border border-line space-y-3 shadow-2xs">
        <p class="text-3xl" aria-hidden="true">🔍</p>
        <p class="text-sm font-semibold text-ink">No encontramos productos</p>
        <p class="text-xs">Probá con otra palabra o limpiá los filtros.</p>
        <div class="pt-1">
          <button type="button" data-reset-filters
            class="inline-flex items-center justify-center rounded-xl bg-stone-100 hover:bg-stone-200 active:scale-95 text-espresso border border-line min-h-11 px-4 text-xs font-bold transition-all cursor-pointer">
            Limpiar filtros
          </button>
        </div>
      </div>`;
    return;
  }

  const offersHtml = matchingOffers.length ? `
    <section class="space-y-2.5" aria-label="Combos y Ofertas">
      <div class="flex items-center justify-between gap-2 pt-1 sticky top-(--header-h) z-10 bg-base py-1">
        <div class="flex items-center gap-2">
          <h2 class="text-xs font-extrabold uppercase tracking-wider text-espresso">🔥 Combos y Ofertas</h2>
          <span class="text-xs font-bold text-amber-900 bg-amber-100 rounded-full px-2 py-0.5 tabular-nums">${matchingOffers.length}</span>
        </div>
        ${activeCategory !== OFFERS_FILTER ? `<a href="/ofertas" class="text-xs font-bold text-tan-ink hover:text-espresso underline">Ver en /ofertas &rarr;</a>` : ''}
      </div>
      <div class="grid grid-cols-1 gap-2.5">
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

      productsHtml = Object.entries(grouped).map(([category, items]) => `
        <section class="space-y-2.5">
          <div class="flex items-center gap-2 pt-2 sticky top-(--header-h) z-10 bg-base py-1">
            <h2 class="text-xs font-extrabold uppercase tracking-wider text-muted">${escapeHtml(category)}</h2>
            <span class="text-xs font-bold text-muted bg-stone-100 rounded-full px-2 py-0.5 tabular-nums">${items.length}</span>
          </div>
          <div class="grid grid-cols-1 gap-2.5">
            ${items.map(renderProductCard).join('')}
          </div>
        </section>
      `).join('');
    } else {
      productsHtml = `
        <div class="grid grid-cols-1 gap-2.5">
          ${filtered.map(renderProductCard).join('')}
        </div>`;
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
          class="rounded-xl bg-amber-50 hover:bg-amber-100 active:scale-95 text-amber-950 border border-amber-300 min-h-11 px-2.5 text-xs font-extrabold transition-all cursor-pointer tabular-nums">
          ${formatGrams(g)}
        </button>
      `).join('')}
      <button type="button" data-close-weight="${safeId}" aria-label="Cerrar selector de peso"
        class="rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-600 min-h-11 px-2.5 text-xs font-bold cursor-pointer">
        ✕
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
      <button disabled class="rounded-xl bg-stone-100 text-muted min-h-11 px-3 text-xs font-bold cursor-not-allowed">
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
        class="btn-add-item rounded-xl bg-amber-50 hover:bg-amber-100 active:scale-95 text-amber-950 border border-amber-300 min-h-11 px-3.5 text-xs font-bold transition-all flex items-center gap-1 shadow-2xs cursor-pointer">
        <span aria-hidden="true">⚖️</span>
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
    <div class="catalog-card p-3.5 sm:p-4 rounded-2xl border border-line ${
      isAvailable ? 'bg-white shadow-2xs hover:shadow-xs' : 'bg-stone-50'
    } transition-all flex ${isPickerOpen ? 'flex-col items-stretch' : 'items-center justify-between'} gap-3">
      <div class="min-w-0 flex-1">
        <div class="flex items-center gap-2 flex-wrap">
          <span class="font-bold text-sm ${isAvailable ? 'text-ink' : 'text-muted'} leading-snug break-words">${safeName}</span>
          ${!isAvailable ? '<span class="px-2 py-0.5 rounded bg-stone-200 text-stone-600 text-xs font-bold">Sin stock</span>' : ''}
        </div>
        ${safeDesc ? `<p class="text-xs text-muted mt-0.5 leading-relaxed line-clamp-2 break-words">${safeDesc}</p>` : ''}
        <div class="flex items-baseline gap-2 flex-wrap mt-1.5">
          <p class="text-sm font-black ${isAvailable ? 'text-ink' : 'text-muted line-through'} tabular-nums">${formatPrice(p.precio)}${isKg ? '<span class="text-xs font-semibold text-muted"> /kg</span>' : ''}</p>
          ${cartItem && isKg ? `<span class="text-xs font-bold text-emerald-700 tabular-nums">· ${formatPrice(getItemSubtotal(cartItem))}</span>` : ''}
        </div>
      </div>

      <div class="shrink-0 flex items-center ${isPickerOpen ? 'justify-end' : ''}" data-card-controls="${safeId}" data-qty="${inCart}">
        ${renderProductControls(p)}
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

document.addEventListener('click', (e) => {
  const retryBtn = e.target.closest('#btn-retry-catalog');
  if (retryBtn) {
    loadCatalog();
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
    hideOutOfStock = false;
    const searchEl = document.getElementById('search');
    if (searchEl) searchEl.value = '';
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
      if (ok) showToast('¡Promo agregada al pedido!');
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
    const value = e.target.value.toLowerCase().trim();
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      searchQuery = value;
      renderProducts();
    }, 150);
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
      showToast('¡Catálogo compartido!');
    } catch (e) {}
  } else {
    try {
      await navigator.clipboard.writeText(shareData.url);
      showToast('¡Enlace del catálogo copiado!');
    } catch (e) {
      showToast('Copiá el enlace: ' + shareData.url);
    }
  }
}

initHeader({
  logoHref: '/',
  subtitle: 'Fiambres • Bebidas • Almacén',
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
    subtitle: 'Fiambres • Bebidas • Almacén',
    activeNav: 'catalogo'
  });
});
