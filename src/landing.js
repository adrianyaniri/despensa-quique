import { getInquiryUrl } from './services/whatsapp.service.js';
import { syncSettings, getSettings } from './services/settings.service.js';
import { isOfferVisibleIn } from './services/offers.service.js';
import { STORE_INFO, getStoreOpenStatus } from './utils/hours.js';
import { escapeHtml } from './utils/html.js';
import { CONFIG } from './config.js';

/**
 * Summarizes visible store products by category for landing or storefront previews.
 *
 * @param {Array<object>} products
 * @returns {Array<{ category: string, totalCount: number, availableCount: number, minPrice: number, hasKg: boolean, samples: string[] }>}
 */
export function groupStoreCategories(products = []) {
  const groups = new Map();

  for (const p of products) {
    if (!p || p.visible_tienda === false) continue;
    const category = p.categoria || 'Varios';
    let entry = groups.get(category);
    if (!entry) {
      entry = {
        category,
        totalCount: 0,
        availableCount: 0,
        minPrice: Infinity,
        _minAvailablePrice: Infinity,
        hasKg: false,
        samples: []
      };
      groups.set(category, entry);
    }

    entry.totalCount += 1;
    const isAvailable = p.disponible !== false;
    if (isAvailable) entry.availableCount += 1;
    if (p.unidad === 'kg') entry.hasKg = true;

    const price = Number(p.precio);
    if (Number.isFinite(price)) {
      if (price < entry.minPrice) entry.minPrice = price;
      if (isAvailable && price < entry._minAvailablePrice) {
        entry._minAvailablePrice = price;
      }
    }

    if (p.nombre && entry.samples.length < 3) {
      entry.samples.push(p.nombre);
    }
  }

  return Array.from(groups.values()).map(({ _minAvailablePrice, ...rest }) => ({
    ...rest,
    minPrice: Number.isFinite(_minAvailablePrice)
      ? _minAvailablePrice
      : (Number.isFinite(rest.minPrice) ? rest.minPrice : 0)
  }));
}

/**
 * Selects active, non-expired offers up to the requested limit.
 *
 * @param {Array<object>} offers
 * @param {number} [limit=3]
 * @param {Date} [now=new Date()]
 * @returns {Array<object>}
 */
export function selectFeaturedOffers(offers = [], limit = 3, now = new Date()) {
  return (offers || [])
    .filter(o => isOfferVisibleIn(o, 'ofertas', now) || isOfferVisibleIn(o, 'catalogo', now))
    .slice(0, limit);
}

function updateLandingLinks() {
  const waBtn = document.getElementById('btn-wa-landing');
  const igBtn = document.getElementById('landing-ig-btn');

  const inquiryUrl = getInquiryUrl('¡Hola! Me comunico desde la web de Despensa Quique.');

  if (waBtn) waBtn.href = inquiryUrl;
  if (igBtn && CONFIG.INSTAGRAM_URL) {
    igBtn.href = CONFIG.INSTAGRAM_URL;
  }
}

function renderStoreHoursAndLocation() {
  const statusEl = document.getElementById('landing-status-badge');
  const hoursEl = document.getElementById('landing-hours-text');
  const mapsLink = document.getElementById('landing-maps-link');
  const status = getStoreOpenStatus(new Date(), getSettings());
  const schedule = STORE_INFO.schedules[status.season] || STORE_INFO.schedules.winter;

  if (statusEl) {
    const dotClass = status.isOpen ? 'bg-emerald-600' : 'bg-amber-600';
    const pillClass = status.isOpen
      ? 'inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-bold text-emerald-800 tabular-nums'
      : 'inline-flex items-center gap-1.5 rounded-full bg-stone-200/70 border border-stone-300/70 px-3 py-1 text-xs font-bold text-stone-700 tabular-nums';

    statusEl.className = pillClass;
    statusEl.innerHTML = `<span class="w-1.5 h-1.5 rounded-full ${dotClass}"></span><span>${escapeHtml(status.label)}</span>`;
  }

  if (hoursEl) {
    hoursEl.textContent = status.notice
      ? `${status.notice} · Lun a Sáb ${schedule.morning} y ${schedule.afternoon}`
      : `Lun a Sáb · ${schedule.morning} y ${schedule.afternoon} (${schedule.label})`;
  }

  if (mapsLink && STORE_INFO.mapsUrl) {
    mapsLink.href = STORE_INFO.mapsUrl;
  }
}

if (typeof document !== 'undefined') {
  updateLandingLinks();
  renderStoreHoursAndLocation();
  syncSettings(() => {
    updateLandingLinks();
    renderStoreHoursAndLocation();
  });
}
