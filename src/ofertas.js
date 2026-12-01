import { fetchOffers, isOfferVisibleIn } from './services/offers.service.js';
import { getInquiryUrl } from './services/whatsapp.service.js';
import { syncSettings } from './services/settings.service.js';
import { cartStore, getOfferCartId } from './state/cart.state.js';
import { formatPrice, formatVigencia, calculateDiscountPercent, calculateSavings } from './utils/formatters.js';
import { escapeHtml } from './utils/html.js';
import { showToast, initCartDrawer, initHeader, initFooter } from './components/index.js';

let activeOffers = [];
let hasLoadedOffers = false;

const OFERTA_ICONS = {
  tag: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".75" fill="currentColor" stroke="none"/></svg>`,
  clock: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`,
  box: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>`,
  share: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.59 13.51 6.83 3.98"/><path d="m15.41 6.51-6.82 3.98"/></svg>`,
  repeat: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>`,
  arrowRight: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>`,
  plus: `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>`,
  minus: `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/></svg>`,
  whatsapp: `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/></svg>`
};

function renderSkeletonTickets() {
  return `
    <div class="rounded-2xl border border-line bg-white shadow-2xs overflow-hidden grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_280px] animate-pulse" aria-label="Cargando ofertas">
      <div class="p-5 sm:p-6 space-y-3">
        <div class="flex items-center gap-2">
          <div class="h-6 w-28 rounded-full bg-surface-warm"></div>
          <div class="h-6 w-24 rounded-full bg-surface-warm"></div>
        </div>
        <div class="h-6 w-64 max-w-[85%] rounded bg-surface-warm"></div>
        <div class="h-4 w-full max-w-[90%] rounded bg-surface-warm"></div>
        <div class="h-4 w-32 rounded bg-tan-light pt-2"></div>
      </div>
      <div class="bg-surface-warm border-t md:border-t-0 md:border-l border-line p-5 sm:p-6 flex flex-col justify-between gap-4">
        <div class="h-6 w-20 rounded-full bg-line"></div>
        <div class="space-y-2">
          <div class="h-8 w-28 rounded bg-line"></div>
          <div class="h-3.5 w-24 rounded bg-line"></div>
        </div>
        <div class="h-11 w-full rounded-xl bg-line"></div>
      </div>
    </div>
  `;
}

function updateOffersCount(count, isError = false) {
  const countEl = document.getElementById('ofertas-count');
  if (!countEl) return;
  if (isError) {
    countEl.textContent = 'Sin conexión con las ofertas';
    return;
  }
  if (count === 0) {
    countEl.textContent = 'Sin promos activas';
    return;
  }
  countEl.textContent = `${count} ${count === 1 ? 'promo activa' : 'promos activas'}`;
}

export async function loadOfertas() {
  const container = document.getElementById('ofertas-container');
  if (!container) return;

  const countEl = document.getElementById('ofertas-count');
  if (countEl) countEl.textContent = 'Cargando promos...';
  container.innerHTML = renderSkeletonTickets() + renderSkeletonTickets();

  try {
    activeOffers = await fetchOffers();
    hasLoadedOffers = true;
    renderOfertas();
  } catch (err) {
    console.error('Ofertas load failed:', err);
    updateOffersCount(0, true);
    container.innerHTML = `
      <div class="p-8 text-center bg-white rounded-2xl border border-line space-y-3 shadow-2xs" role="alert">
        <p class="font-display text-lg font-extrabold text-espresso">No pudimos cargar las ofertas</p>
        <p class="text-xs sm:text-sm text-muted max-w-sm mx-auto">Verificá tu conexión e intentá nuevamente.</p>
        <div class="pt-1">
          <button id="btn-retry-ofertas" type="button"
            class="inline-flex items-center justify-center rounded-xl bg-espresso hover:bg-stone-900 active:scale-95 text-white min-h-11 px-5 text-xs font-bold cursor-pointer transition-all">
            Reintentar
          </button>
        </div>
      </div>`;
  }
}

function renderOfertaControls(o) {
  const inCart = cartStore.getQuantity(getOfferCartId(o.id));
  const maxStock = o.stock_limite || 99;
  const safeId = escapeHtml(o.id);

  if (inCart === 0) {
    return `
      <button type="button" data-add-oferta="${safeId}"
        class="w-full min-h-11 rounded-xl bg-espresso hover:bg-stone-900 active:scale-98 text-white px-4 py-2.5 text-xs sm:text-sm font-extrabold shadow-xs transition-all flex items-center justify-center gap-2 cursor-pointer border border-stone-800">
        <span class="text-tan">${OFERTA_ICONS.plus}</span>
        <span>Agregar al pedido</span>
      </button>
    `;
  }

  const maxReached = inCart >= maxStock;

  return `
    <div class="w-full min-h-11 flex items-center justify-between bg-white rounded-xl p-1 border border-line shadow-2xs">
      <button type="button" data-dec-oferta="${safeId}" aria-label="Quitar un combo"
        class="size-11 rounded-lg bg-surface-warm hover:bg-tan-light text-espresso flex items-center justify-center active:scale-95 transition-colors cursor-pointer">
        ${OFERTA_ICONS.minus}
      </button>
      <div class="text-center px-2">
        <span class="text-xs uppercase tracking-wide font-bold text-muted block leading-none">Agregados</span>
        <span class="text-sm font-extrabold text-espresso leading-tight tabular-nums">${inCart} ${inCart === 1 ? 'combo' : 'combos'}</span>
      </div>
      <button type="button" data-inc-oferta="${safeId}" aria-label="Agregar otro combo"
        ${maxReached ? 'disabled aria-disabled="true"' : ''}
        class="size-11 rounded-lg flex items-center justify-center transition-colors ${
          maxReached
            ? 'bg-stone-100 text-muted opacity-45 cursor-not-allowed'
            : 'bg-surface-warm hover:bg-tan-light text-espresso active:scale-95 cursor-pointer'
        }">
        ${OFERTA_ICONS.plus}
      </button>
    </div>
  `;
}

function renderCatalogLinkBanner() {
  return `
    <div class="p-4 sm:p-5 rounded-2xl bg-white border border-line flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left shadow-2xs">
      <div class="space-y-0.5">
        <p class="font-display font-extrabold text-sm sm:text-[1rem] text-espresso">¿Querés sumar fiambres, bebidas o snacks?</p>
        <p class="text-xs text-muted">Tu pedido se mantiene guardado al pasar al catálogo completo.</p>
      </div>
      <a href="/catalogo"
        class="inline-flex items-center justify-center gap-1.5 rounded-xl bg-espresso hover:bg-stone-900 active:scale-95 text-white min-h-11 px-4 text-xs font-extrabold shadow-xs transition-all shrink-0">
        <span>Ver Catálogo Completo</span>
        ${OFERTA_ICONS.arrowRight}
      </a>
    </div>
  `;
}

function renderOfertas() {
  const container = document.getElementById('ofertas-container');
  if (!container) return;

  const now = new Date();
  const validOffers = activeOffers.filter(o => isOfferVisibleIn(o, 'ofertas', now));
  updateOffersCount(validOffers.length, false);

  const isEmptyCart = cartStore.getTotalCount() === 0;
  const lastOrder = cartStore.getLastOrder();
  const repeatHtml = lastOrder ? `
    <div id="repeat-order-banner" class="p-3.5 sm:px-4 rounded-2xl bg-white border border-line ${isEmptyCart ? 'flex' : 'hidden'} items-center justify-between gap-3 shadow-2xs">
      <div class="min-w-0">
        <p class="text-xs font-extrabold text-espresso">¿Querés repetir tu último pedido?</p>
        <p class="text-xs text-muted truncate tabular-nums">${lastOrder.items.length} ítem(s) · ${formatPrice(lastOrder.total)}</p>
      </div>
      <button type="button" data-repeat-last-order
        class="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-surface-warm hover:bg-tan-light border border-line text-espresso min-h-11 px-3.5 text-xs font-bold cursor-pointer transition-all">
        ${OFERTA_ICONS.repeat}
        <span>Cargar</span>
      </button>
    </div>
  ` : '';

  if (validOffers.length === 0) {
    const inquiryUrl = escapeHtml(getInquiryUrl('¡Hola! Quería consultar por las ofertas del día.'));
    container.innerHTML = `
      ${repeatHtml}
      <div class="p-8 text-center bg-white rounded-2xl border border-line space-y-3 shadow-2xs">
        <div class="w-11 h-11 rounded-2xl bg-surface-warm border border-line text-espresso flex items-center justify-center mx-auto">
          ${OFERTA_ICONS.clock}
        </div>
        <h2 class="font-display font-extrabold text-lg text-espresso">No hay ofertas activas en este momento</h2>
        <p class="text-xs sm:text-sm text-muted max-w-md mx-auto leading-relaxed">
          Estamos preparando los próximos combos del día. Mientras tanto podés recorrer todo nuestro catálogo o escribirnos por WhatsApp.
        </p>
        <div class="pt-2 flex flex-wrap items-center justify-center gap-2.5">
          <a href="/catalogo" class="inline-flex items-center gap-1.5 rounded-xl bg-espresso text-white px-4 min-h-11 py-2.5 text-xs font-bold hover:bg-stone-900 transition-all shadow-xs">
            <span>Ver Catálogo Completo</span>
            ${OFERTA_ICONS.arrowRight}
          </a>
          <a href="${inquiryUrl}" target="_blank" rel="noopener" class="btn-wa-inquiry inline-flex items-center gap-1.5 rounded-xl bg-wa text-white px-4 min-h-11 py-2.5 text-xs font-bold hover:bg-wa-hover transition-all shadow-xs cursor-pointer">
            ${OFERTA_ICONS.whatsapp}
            <span>Consultar por WhatsApp</span>
          </a>
        </div>
      </div>
    `;
    return;
  }

  const cardsHtml = validOffers.map(o => {
    const ahorro = calculateSavings(o.precio_regular, o.precio_oferta);
    const porcentajeOff = calculateDiscountPercent(o.precio_regular, o.precio_oferta);
    const vigenciaInfo = formatVigencia(o.vigencia_hasta);
    const inCart = cartStore.getQuantity(getOfferCartId(o.id));
    const safeId = escapeHtml(o.id);
    const safeTitle = escapeHtml(o.titulo);
    const safeDesc = escapeHtml(o.descripcion);

    const stockChip = o.stock_limite
      ? `
        <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border ${
          o.stock_limite < 5
            ? 'bg-rose-50 text-rose-800 border-rose-200'
            : 'bg-surface-warm text-espresso border-line'
        }">
          ${OFERTA_ICONS.box}
          <span class="tabular-nums">${o.stock_limite < 5 ? 'Últimas ' + escapeHtml(o.stock_limite) + ' un.' : 'Quedan ' + escapeHtml(o.stock_limite) + ' un.'}</span>
        </span>
      `
      : '';

    const vigenciaChip = vigenciaInfo
      ? `
        <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border ${
          vigenciaInfo.urgent
            ? 'bg-amber-50 text-amber-900 border-amber-200'
            : 'bg-surface-warm text-muted border-line'
        }">
          ${OFERTA_ICONS.clock}
          <span class="tabular-nums">${escapeHtml(vigenciaInfo.label)}</span>
        </span>
      `
      : '';

    const stubBadge = porcentajeOff
      ? `
        <span class="inline-flex items-center gap-1.5 self-start px-3 py-1 rounded-full text-xs font-extrabold bg-espresso text-tan uppercase tracking-wider">
          ${OFERTA_ICONS.tag}
          <span class="tabular-nums">-${porcentajeOff}% OFF</span>
        </span>
      `
      : `
        <span class="inline-flex items-center gap-1.5 self-start px-3 py-1 rounded-full text-xs font-extrabold bg-espresso text-tan uppercase tracking-wider">
          ${OFERTA_ICONS.tag}
          <span>Oferta Especial</span>
        </span>
      `;

    return `
      <article class="bg-white rounded-2xl border border-line shadow-2xs hover:shadow-sm transition-shadow overflow-hidden grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_280px]">
        <div class="p-5 sm:p-6 flex flex-col justify-between gap-4 min-w-0">
          <div class="space-y-2.5">
            ${(stockChip || vigenciaChip) ? `
              <div class="flex items-center gap-2 flex-wrap">
                ${stockChip}
                ${vigenciaChip}
              </div>
            ` : ''}

            <h2 class="font-display font-extrabold text-lg sm:text-xl text-espresso leading-snug tracking-tight break-words">
              ${safeTitle}
            </h2>

            ${safeDesc ? `
              <p class="text-xs sm:text-sm text-muted leading-relaxed break-words">
                ${safeDesc}
              </p>
            ` : ''}
          </div>

          <div class="pt-1 flex items-center justify-between gap-2">
            <button type="button" data-share-oferta="${safeId}" aria-label="Compartir ${safeTitle}"
              class="inline-flex items-center gap-1.5 min-h-11 px-2 -ml-2 rounded-lg text-xs font-bold text-tan-ink hover:text-espresso hover:bg-surface-warm active:scale-95 transition-colors cursor-pointer">
              ${OFERTA_ICONS.share}
              <span>Compartir oferta</span>
            </button>
          </div>
        </div>

        <div class="bg-surface-warm border-t md:border-t-0 md:border-l border-line p-5 sm:p-6 flex flex-col justify-between gap-4">
          ${stubBadge}

          <div class="space-y-1">
            <div class="flex items-baseline gap-2 flex-wrap tabular-nums">
              <span class="font-display text-2xl sm:text-3xl font-extrabold text-espresso leading-none tracking-tight">
                ${formatPrice(o.precio_oferta)}
              </span>
              ${o.precio_regular ? `
                <span class="text-xs sm:text-sm text-muted line-through font-semibold">
                  ${formatPrice(o.precio_regular)}
                </span>
              ` : ''}
            </div>
            ${ahorro > 0 ? `
              <p class="text-xs font-extrabold text-emerald-800 tabular-nums">
                Ahorrás ${formatPrice(ahorro)}
              </p>
            ` : ''}
            <p class="text-xs font-medium text-muted">Por combo / unidad</p>
          </div>

          <div class="flex" data-oferta-controls="${safeId}" data-qty="${inCart}">
            ${renderOfertaControls(o)}
          </div>
        </div>
      </article>
    `;
  }).join('');

  container.innerHTML = repeatHtml + cardsHtml + renderCatalogLinkBanner();
}

function syncOfertaControls() {
  const repeatBanner = document.getElementById('repeat-order-banner');
  if (repeatBanner) {
    const showRepeat = cartStore.getTotalCount() === 0 && Boolean(cartStore.getLastOrder());
    repeatBanner.classList.toggle('hidden', !showRepeat);
    repeatBanner.classList.toggle('flex', showRepeat);
  }

  document.querySelectorAll('[data-oferta-controls]').forEach(container => {
    const id = container.getAttribute('data-oferta-controls');
    const oferta = activeOffers.find(item => String(item.id) === id);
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
    container.innerHTML = renderOfertaControls(oferta);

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

async function shareOferta(oferta) {
  const url = window.location.origin + '/ofertas';
  const shareData = {
    title: `${oferta.titulo} — Despensa Quique`,
    text: `¡Mirá esta oferta en Despensa Quique! ${oferta.titulo} a ${formatPrice(oferta.precio_oferta)}:`,
    url
  };

  if (navigator.share) {
    try {
      await navigator.share(shareData);
      showToast('¡Oferta compartida!');
    } catch (e) {}
  } else {
    try {
      await navigator.clipboard.writeText(`${shareData.text} ${url}`);
      showToast('¡Enlace copiado al portapapeles!');
    } catch (e) {
      showToast('Copiá el enlace: ' + url);
    }
  }
}

document.addEventListener('click', (e) => {
  const retryBtn = e.target.closest('#btn-retry-ofertas');
  if (retryBtn) {
    loadOfertas();
    return;
  }

  const repeatBtn = e.target.closest('[data-repeat-last-order]');
  if (repeatBtn) {
    if (cartStore.restoreLastOrder()) {
      showToast('Último pedido cargado');
      renderOfertas();
    }
    return;
  }

  const addBtn = e.target.closest('[data-add-oferta]');
  if (addBtn) {
    e.preventDefault();
    const id = addBtn.getAttribute('data-add-oferta');
    const oferta = activeOffers.find(item => String(item.id) === id);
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

  const incBtn = e.target.closest('[data-inc-oferta]');
  if (incBtn) {
    e.preventDefault();
    const id = incBtn.getAttribute('data-inc-oferta');
    const ok = cartStore.increment(getOfferCartId(id));
    if (!ok) showToast('Alcanzaste el máximo disponible para este combo', true);
    return;
  }

  const decBtn = e.target.closest('[data-dec-oferta]');
  if (decBtn) {
    e.preventDefault();
    const id = decBtn.getAttribute('data-dec-oferta');
    cartStore.decrement(getOfferCartId(id));
    return;
  }

  const shareBtn = e.target.closest('[data-share-oferta]');
  if (shareBtn) {
    e.preventDefault();
    const id = shareBtn.getAttribute('data-share-oferta');
    const oferta = activeOffers.find(item => String(item.id) === id);
    if (oferta) shareOferta(oferta);
  }
});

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
}

initHeader({
  logoHref: '/',
  subtitle: 'Fiambres · Picadas · Bebidas',
  activeNav: 'ofertas',
  inquiryGreeting: '¡Hola! Quería consultar por las ofertas del día.'
});

initFooter({
  showShareCard: false,
  instagramNotice: 'Seguinos para enterarte primero de nuevas ofertas',
  copyrightText: '© Despensa Quique — Promociones y Combos Especiales'
});

initCartDrawer({
  store: cartStore,
  mode: 'tienda',
  canal: 'ofertas',
  itemTypeLabel: 'producto',
  itemTypeLabelPlural: 'productos',
  modalTitle: 'Tu Pedido',
  modalSubtitle: 'Revisá los ítems antes de enviar por WhatsApp',
  onCartChange: () => syncOfertaControls()
});

loadOfertas();

syncSettings(() => {
  initHeader({
    logoHref: '/',
    subtitle: 'Fiambres · Picadas · Bebidas',
    activeNav: 'ofertas',
    inquiryGreeting: '¡Hola! Quería consultar por las ofertas del día.'
  });
  if (hasLoadedOffers) renderOfertas();
});
