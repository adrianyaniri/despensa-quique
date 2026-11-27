import { CONFIG } from '../config.js';
import { getInquiryUrl } from '../services/whatsapp.service.js';
import { getSettings } from '../services/settings.service.js';
import { getStoreOpenStatus } from '../utils/hours.js';
import { escapeHtml } from '../utils/html.js';

/**
 * Mounts the standardized store header into `#site-header`.
 *
 * @param {object} [options]
 * @param {string} [options.logoHref='/'] - URL destination when clicking the logo
 * @param {string} [options.title] - header title (defaults to CONFIG.NEGOCIO)
 * @param {string} [options.subtitle] - store subtitle
 * @param {string} [options.badgeText=''] - optional status pill text (overrides hours badge)
 * @param {boolean} [options.showHoursBadge=true] - whether to show live open/closed badge when badgeText is empty
 * @param {boolean} [options.showStoreNav=true] - whether to show Catálogo / Ofertas quick nav tabs
 * @param {'catalogo'|'ofertas'|null} [options.activeNav=null] - highlighted tab
 * @param {string} [options.inquiryGreeting] - customized WhatsApp greeting
 */
export function initHeader(options = {}) {
  const container = document.getElementById('site-header');
  if (!container) return;

  const logoHref = options.logoHref || '/';
  const title = options.title || CONFIG.NEGOCIO || 'Despensa Quique';
  const subtitle = options.subtitle || 'Fiambres • Bebidas • Almacén';
  const showStoreNav = options.showStoreNav !== false;
  const activeNav = options.activeNav || null;
  const showHoursBadge = options.showHoursBadge !== false;
  const inquiryUrl = getInquiryUrl(options.inquiryGreeting);

  let badgeHtml = '';
  let noticeHtml = '';
  if (options.badgeText) {
    badgeHtml = `
      <span class="inline-flex items-center gap-1.5 rounded-full bg-tan-light px-2 py-0.5 text-[10px] sm:text-[11px] font-extrabold text-espresso border border-tan/50 shrink-0">
        <span class="w-1.5 h-1.5 rounded-full bg-tan-ink"></span> ${escapeHtml(options.badgeText)}
      </span>
    `;
  } else if (showHoursBadge) {
    const status = getStoreOpenStatus(new Date(), getSettings());
    const shortLabel = status.isOpen ? 'Abierto ahora' : 'Cerrado';
    const dotClass = status.isOpen ? 'bg-emerald-600' : 'bg-amber-600';
    const badgeClass = status.isOpen
      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
      : 'bg-stone-200/70 text-stone-700 border-stone-300/60';
    badgeHtml = `
      <span title="${escapeHtml(status.label)}" class="inline-flex items-center gap-1.5 rounded-full ${badgeClass} px-2 py-0.5 text-[10px] sm:text-[11px] font-extrabold border shrink-0">
        <span class="w-1.5 h-1.5 rounded-full ${dotClass}"></span> ${escapeHtml(shortLabel)}
      </span>
    `;
    if (status.notice) {
      noticeHtml = `
        <div class="bg-amber-50 border-b border-amber-200 px-4 py-1.5 text-center text-[11px] font-bold text-amber-950">
          ${escapeHtml(status.notice)}
        </div>
      `;
    }
  }

  const navHtml = showStoreNav ? `
    <nav aria-label="Secciones de la tienda" class="max-w-xl mx-auto px-4 pb-2.5 flex items-center gap-2">
      <a href="/catalogo"
         ${activeNav === 'catalogo' ? 'aria-current="page"' : ''}
         class="flex-1 inline-flex items-center justify-center gap-1.5 min-h-10 rounded-xl px-3 text-xs font-extrabold transition-all ${
           activeNav === 'catalogo'
             ? 'bg-espresso text-white shadow-2xs'
             : 'bg-white text-stone-700 border border-line hover:bg-stone-50'
         }">
        <span aria-hidden="true">🏷️</span>
        <span>Catálogo</span>
      </a>
      <a href="/ofertas"
         ${activeNav === 'ofertas' ? 'aria-current="page"' : ''}
         class="flex-1 inline-flex items-center justify-center gap-1.5 min-h-10 rounded-xl px-3 text-xs font-extrabold transition-all ${
           activeNav === 'ofertas'
             ? 'bg-espresso text-white shadow-2xs'
             : 'bg-amber-50 text-amber-950 border border-amber-200 hover:bg-amber-100/70'
         }">
        <span aria-hidden="true">🔥</span>
        <span>Ofertas y Combos</span>
      </a>
    </nav>
  ` : '';

  const safeLogoHref = escapeHtml(logoHref);
  const safeTitle = escapeHtml(title);
  const safeSubtitle = escapeHtml(subtitle);
  const safeInquiryUrl = escapeHtml(inquiryUrl);

  container.className = 'sticky top-0 z-30 bg-base/95 backdrop-blur-md border-b border-line shadow-xs';
  container.innerHTML = `
    ${noticeHtml}
    <div class="max-w-xl mx-auto px-4 py-3 sm:py-3.5 flex items-center justify-between gap-3">
      <div class="flex items-center gap-3 sm:gap-3.5 min-w-0">
        <a href="${safeLogoHref}" class="shrink-0 transition-transform hover:scale-105 active:scale-95" title="Ir al inicio">
          <img src="/logo/logo-128.png" width="56" height="56" decoding="async" alt="${safeTitle}" class="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl object-cover bg-white border border-line shadow-2xs" />
        </a>
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-2">
            <a href="${safeLogoHref}" class="font-black text-lg sm:text-xl leading-tight truncate text-espresso tracking-tight hover:opacity-80 transition-opacity" title="Ir al inicio">
              ${safeTitle}
            </a>
            ${badgeHtml}
          </div>
          <p class="text-xs text-muted truncate mt-0.5 font-medium">${safeSubtitle}</p>
        </div>
      </div>

      <div class="shrink-0 flex items-center gap-2">
        <a id="btn-wa-header" href="${safeInquiryUrl}" target="_blank" rel="noopener"
           class="btn-wa-inquiry inline-flex items-center gap-1.5 rounded-2xl bg-wa hover:bg-wa-hover active:scale-95 text-white min-h-11 px-3.5 sm:px-4 text-xs font-black shadow-sm transition-all cursor-pointer"
           aria-label="Consultar por WhatsApp">
          <span class="text-sm" aria-hidden="true">✆</span>
          <span class="hidden sm:inline">WhatsApp</span>
        </a>
      </div>
    </div>
    ${navHtml}
  `;

  const syncHeaderHeight = () => {
    document.documentElement.style.setProperty('--header-h', `${container.offsetHeight}px`);
  };
  syncHeaderHeight();
  if (!container._headerObserver && 'ResizeObserver' in window) {
    container._headerObserver = new ResizeObserver(syncHeaderHeight);
    container._headerObserver.observe(container);
  }
}
