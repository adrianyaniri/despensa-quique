import { fetchEventProducts, getEventProductPrice } from './services/products.service.js';
import { syncSettings } from './services/settings.service.js';
import { eventosCartStore, formatGrams, getItemSubtotal } from './state/cart.state.js';
import { formatPrice } from './utils/formatters.js';
import { escapeHtml } from './utils/html.js';
import { showToast, initCartDrawer, initHeader, initFooter } from './components/index.js';

let eventProducts = [];
let activeCategory = 'Todas';
let searchQuery = '';
let openWeightPickerId = null;
let searchTimer = null;

const WEIGHT_PRESETS = [100, 200, 250, 500, 1000];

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
    eventProducts = await fetchEventProducts();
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

function getFilterPillClass(isSelected) {
  return isSelected
    ? 'bg-espresso text-white shadow-xs'
    : 'bg-stone-100 hover:bg-stone-200 text-stone-700';
}

function syncActiveFilterPills() {
  const filtersEl = document.getElementById('eventos-filters');
  if (!filtersEl) return;

  filtersEl.querySelectorAll('.cat-pill').forEach(btn => {
    const isSelected = btn.getAttribute('data-cat') === activeCategory;
    btn.setAttribute('aria-pressed', String(isSelected));
    btn.className = `cat-pill shrink-0 rounded-full inline-flex items-center min-h-11 px-4 text-sm font-semibold transition-all cursor-pointer ${getFilterPillClass(isSelected)}`;
  });
}

function renderFilters() {
  const filtersEl = document.getElementById('eventos-filters');
  if (!filtersEl) return;

  const categories = ['Todas', ...new Set(eventProducts.map(p => p.categoria).filter(Boolean))];
  filtersEl.innerHTML = categories.map(cat => {
    const safeCat = escapeHtml(cat);
    const isSelected = cat === activeCategory;
    return `
      <button type="button" data-cat="${safeCat}" aria-pressed="${isSelected}"
        class="cat-pill shrink-0 rounded-full inline-flex items-center min-h-11 px-4 text-sm font-semibold transition-all cursor-pointer ${getFilterPillClass(isSelected)}">
        ${safeCat}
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
        class="rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-600 min-h-11 px-2.5 text-xs font-bold cursor-pointer">
        ✕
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
  const eventPrice = getEventProductPrice(p);
  const hasSpecialPrice = p.precio_consignacion != null && Number(p.precio_consignacion) > 0 && Number(p.precio_consignacion) !== Number(p.precio);
  const inCart = eventosCartStore.getQuantity(p.id);
  const cartItem = eventosCartStore.getItem(p.id);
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
          ${hasSpecialPrice ? '<span class="px-2 py-0.5 rounded bg-tan-light text-espresso border border-tan/50 text-[10px] font-bold">Tarifa Salón</span>' : ''}
          ${!isAvailable ? '<span class="px-2 py-0.5 rounded bg-stone-200 text-stone-600 text-xs font-bold">Sin stock</span>' : ''}
        </div>
        ${safeDesc ? `<p class="text-xs text-muted mt-0.5 leading-relaxed line-clamp-2 break-words">${safeDesc}</p>` : ''}
        <div class="flex items-baseline gap-2 flex-wrap mt-1.5">
          <p class="text-sm font-black ${isAvailable ? 'text-ink' : 'text-muted line-through'} tabular-nums">${formatPrice(eventPrice)}${isKg ? '<span class="text-xs font-semibold text-muted"> /kg</span>' : ''}</p>
          ${cartItem && isKg ? `<span class="text-xs font-bold text-emerald-700 tabular-nums">· ${formatPrice(getItemSubtotal(cartItem))}</span>` : ''}
        </div>
      </div>

      <div class="shrink-0 flex items-center ${isPickerOpen ? 'justify-end' : ''}" data-card-controls="${safeId}" data-qty="${inCart}">
        ${renderProductControls(p)}
      </div>
    </div>
  `;
}

function renderProducts() {
  const listEl = document.getElementById('eventos-lista');
  if (!listEl) return;

  const filtered = eventProducts
    .filter(p => {
      const matchCat = activeCategory === 'Todas' || p.categoria === activeCategory;
      const matchQuery = ((p.nombre || '') + ' ' + (p.descripcion || '') + ' ' + (p.categoria || '')).toLowerCase().includes(searchQuery);
      return matchCat && matchQuery;
    })
    .sort((a, b) => Number(b.disponible !== false) - Number(a.disponible !== false));

  if (!filtered.length) {
    listEl.innerHTML = `
      <div class="py-12 px-4 text-center text-muted bg-white rounded-3xl border border-line space-y-3 shadow-2xs">
        <p class="text-3xl" aria-hidden="true">🎉</p>
        <p class="text-sm font-semibold text-ink">No encontramos productos habilitados para eventos</p>
        <p class="text-xs">Probá limpiando los filtros o escribinos por WhatsApp para consultar por un ítem puntual.</p>
        <div class="pt-1">
          <button type="button" data-reset-eventos
            class="inline-flex items-center justify-center rounded-xl bg-stone-100 hover:bg-stone-200 active:scale-95 text-espresso border border-line min-h-11 px-4 text-xs font-bold transition-all cursor-pointer">
            Ver todos
          </button>
        </div>
      </div>`;
    return;
  }

  if (activeCategory === 'Todas' && !searchQuery) {
    const grouped = {};
    filtered.forEach(p => {
      const cat = p.categoria || 'Varios';
      if (!grouped[cat]) grouped[cat] = [];
      grouped[cat].push(p);
    });

    listEl.innerHTML = Object.entries(grouped).map(([category, items]) => `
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
    listEl.innerHTML = `
      <div class="grid grid-cols-1 gap-2.5">
        ${filtered.map(renderProductCard).join('')}
      </div>`;
  }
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
}

document.addEventListener('click', (e) => {
  if (e.target.closest('#btn-retry-eventos')) {
    loadEventCatalog();
    return;
  }

  if (e.target.closest('[data-reset-eventos]')) {
    searchQuery = '';
    activeCategory = 'Todas';
    const searchEl = document.getElementById('eventos-search');
    if (searchEl) searchEl.value = '';
    syncActiveFilterPills();
    renderProducts();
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
        price: getEventProductPrice(prod)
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
        unit: prod.unidad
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
    const value = e.target.value.toLowerCase().trim();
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
