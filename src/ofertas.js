import { fetchOffers, isOfferVisibleIn } from './services/offers.service.js';
import { getInquiryUrl } from './services/whatsapp.service.js';
import { syncSettings } from './services/settings.service.js';
import { cartStore, getOfferCartId } from './state/cart.state.js';
import { formatPrice, formatVigencia, calculateDiscountPercent, calculateSavings } from './utils/formatters.js';
import { escapeHtml } from './utils/html.js';
import { showToast, initCartDrawer, initHeader, initFooter } from './components/index.js';

let activeOffers = [];

export async function loadOfertas() {
  const container = document.getElementById('ofertas-container');
  if (!container) return;

  try {
    activeOffers = await fetchOffers();
    renderOfertas();
  } catch (err) {
    console.error('Ofertas load failed:', err);
    container.innerHTML = `
      <div class="p-8 text-center bg-white rounded-3xl border border-line space-y-3 shadow-2xs" role="alert">
        <p class="text-sm font-bold text-espresso">No pudimos cargar las ofertas</p>
        <p class="text-xs text-muted">Verificá tu conexión e intentá nuevamente.</p>
        <button id="btn-retry-ofertas" type="button"
          class="inline-flex items-center justify-center rounded-xl bg-espresso hover:bg-stone-900 active:scale-95 text-white min-h-11 px-5 text-xs font-bold cursor-pointer transition-all">
          Reintentar
        </button>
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
        class="flex-1 rounded-2xl bg-espresso hover:bg-stone-900 active:scale-98 text-white px-4 py-3 text-xs sm:text-sm font-black shadow-sm transition-all flex items-center justify-center gap-2 cursor-pointer border border-stone-800">
        <span class="text-tan font-bold">+</span>
        <span>Agregar al pedido</span>
      </button>
    `;
  }

  return `
    <div class="flex-1 flex items-center justify-between bg-stone-100 rounded-2xl p-1.5 border border-stone-200">
      <button type="button" data-dec-oferta="${safeId}" aria-label="Quitar un combo"
        class="size-11 rounded-xl bg-white shadow-2xs flex items-center justify-center font-bold text-base text-stone-700 active:scale-90 cursor-pointer">
        −
      </button>
      <div class="text-center px-2">
        <span class="text-xs uppercase font-bold text-muted block leading-none">Agregados</span>
        <span class="text-sm font-black text-espresso leading-tight tabular-nums">${inCart} ${inCart === 1 ? 'combo' : 'combos'}</span>
      </div>
      <button type="button" data-inc-oferta="${safeId}" aria-label="Agregar otro combo" ${inCart >= maxStock ? 'disabled class="size-11 rounded-xl bg-stone-200 text-muted flex items-center justify-center font-bold text-base cursor-not-allowed"' : 'class="size-11 rounded-xl bg-white shadow-2xs flex items-center justify-center font-bold text-base text-stone-700 active:scale-90 cursor-pointer"'}>
        +
      </button>
    </div>
  `;
}

function renderCatalogLinkBanner() {
  return `
    <div class="p-4 sm:p-5 rounded-3xl bg-white border border-line flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left shadow-2xs">
      <div class="space-y-0.5">
        <p class="font-extrabold text-sm text-espresso">¿Querés sumar fiambres, bebidas o snacks?</p>
        <p class="text-xs text-muted">Tu pedido se mantiene guardado al pasar al catálogo completo.</p>
      </div>
      <a href="/catalogo"
         class="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-espresso hover:bg-stone-900 active:scale-95 text-white min-h-11 px-4 text-xs font-extrabold shadow-xs transition-all shrink-0">
        <span>Ver Catálogo Completo</span>
        <span aria-hidden="true">&rarr;</span>
      </a>
    </div>
  `;
}

function renderOfertas() {
  const container = document.getElementById('ofertas-container');
  if (!container) return;

  const now = new Date();
  const validOffers = activeOffers.filter(o => isOfferVisibleIn(o, 'ofertas', now));

  const lastOrder = cartStore.isEmpty ? cartStore.getLastOrder() : null;
  const repeatHtml = (cartStore.getTotalCount() === 0 && lastOrder) ? `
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

  if (validOffers.length === 0) {
    const inquiryUrl = escapeHtml(getInquiryUrl('¡Hola! Quería consultar por las ofertas del día.'));
    container.innerHTML = `
      ${repeatHtml}
      <div class="p-8 text-center bg-white rounded-3xl border border-line space-y-3 shadow-2xs">
        <div class="text-4xl" aria-hidden="true">⏳</div>
        <h3 class="font-extrabold text-base text-espresso">No hay ofertas activas en este momento</h3>
        <p class="text-xs text-muted max-w-sm mx-auto leading-relaxed">
          Estamos preparando los próximos combos del día. Mientras tanto podés recorrer todo nuestro catálogo o escribirnos por WhatsApp.
        </p>
        <div class="pt-2 flex flex-wrap items-center justify-center gap-2">
          <a href="/catalogo" class="inline-flex items-center gap-1.5 rounded-xl bg-espresso text-white px-4 min-h-11 py-2.5 text-xs font-bold hover:bg-stone-900 transition-all shadow-xs">
            <span>Ver Catálogo Completo &rarr;</span>
          </a>
          <a href="${inquiryUrl}" target="_blank" rel="noopener" class="btn-wa-inquiry inline-flex items-center gap-1.5 rounded-xl bg-wa text-white px-4 min-h-11 py-2.5 text-xs font-bold hover:bg-wa-hover transition-all shadow-xs cursor-pointer">
            <span>✆ Consultar por WhatsApp</span>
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

    return `
      <article class="bg-white rounded-3xl border border-line p-5 sm:p-6 shadow-xs hover:shadow-md transition-all space-y-4 relative overflow-hidden group">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <div class="flex items-center gap-2">
            ${porcentajeOff ? `
              <span class="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-black bg-espresso text-tan border border-tan/30 uppercase tracking-tight shadow-2xs">
                🔥 -${porcentajeOff}% OFF
              </span>
            ` : `
              <span class="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-black bg-stone-100 text-espresso border border-stone-200 uppercase tracking-tight shadow-2xs">
                ⭐ Oferta Especial
              </span>
            `}

            ${o.stock_limite ? `
              <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold ${
                o.stock_limite < 5
                  ? 'bg-rose-100 text-rose-700 border-rose-200'
                  : 'bg-stone-100 text-stone-700 border-stone-200'
              }">
                📦 ${o.stock_limite < 5 ? '¡Últimas ' + escapeHtml(o.stock_limite) + ' un.!' : 'Quedan ' + escapeHtml(o.stock_limite) + ' un.'}
              </span>
            ` : ''}
          </div>

          ${vigenciaInfo ? `
            <span class="inline-flex items-center gap-1 text-xs font-bold ${
              vigenciaInfo.urgent ? 'text-amber-800 font-extrabold' : 'text-muted'
            }">
              <span aria-hidden="true">⏰</span>
              <span>${escapeHtml(vigenciaInfo.label)}</span>
            </span>
          ` : ''}
        </div>

        <div class="space-y-1.5">
          <h3 class="font-extrabold text-base sm:text-lg text-espresso leading-snug tracking-tight break-words">
            ${safeTitle}
          </h3>
          <p class="text-xs sm:text-sm text-stone-600 leading-relaxed break-words">
            ${safeDesc}
          </p>
        </div>

        <div class="pt-3 border-t border-line flex items-baseline justify-between gap-3">
          <div>
            <div class="flex items-baseline gap-2">
              <span class="text-2xl sm:text-3xl font-black text-espresso tracking-tight tabular-nums">
                ${formatPrice(o.precio_oferta)}
              </span>
              ${o.precio_regular ? `
                <span class="text-xs sm:text-sm text-muted line-through font-semibold tabular-nums">
                  ${formatPrice(o.precio_regular)}
                </span>
              ` : ''}
            </div>
            ${ahorro > 0 ? `
              <p class="text-xs font-bold text-emerald-700 mt-0.5 tabular-nums">
                Ahorrás ${formatPrice(ahorro)} en este combo
              </p>
            ` : ''}
          </div>

          <div class="text-right">
            <span class="text-xs font-medium text-muted">Por combo / unidad</span>
          </div>
        </div>

        <div class="flex items-center gap-2 pt-1">
          <div class="flex-1 flex" data-oferta-controls="${safeId}" data-qty="${inCart}">
            ${renderOfertaControls(o)}
          </div>

          <button type="button" data-share-oferta="${safeId}" title="Compartir esta oferta" aria-label="Compartir esta oferta"
            class="rounded-2xl border border-line bg-white hover:bg-stone-50 active:scale-95 text-stone-700 size-11 shrink-0 text-xs font-bold transition-all shadow-2xs cursor-pointer flex items-center justify-center">
            <span aria-hidden="true">🔗</span>
          </button>
        </div>
      </article>
    `;
  }).join('');

  container.innerHTML = repeatHtml + cardsHtml + renderCatalogLinkBanner();
}

function syncOfertaControls() {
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
    title: `${oferta.titulo}`,
    text: `¡Mirá esta oferta! ${oferta.titulo} a sólo ${formatPrice(oferta.precio_oferta)}:`,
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

initHeader({
  logoHref: '/',
  subtitle: 'Fiambres • Bebidas • Almacén',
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
    subtitle: 'Fiambres • Bebidas • Almacén',
    activeNav: 'ofertas',
    inquiryGreeting: '¡Hola! Quería consultar por las ofertas del día.'
  });
  renderOfertas();
});
