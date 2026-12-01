import { CONFIG } from '../config.js';
import { getInquiryUrl } from '../services/whatsapp.service.js';
import { getSettings } from '../services/settings.service.js';
import { getStoreOpenStatus } from '../utils/hours.js';
import { escapeHtml } from '../utils/html.js';

const ICONS = {
  tag: `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".75" fill="currentColor" stroke="none"/></svg>`,
  flame: `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>`,
  whatsapp: `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.5 8.5 0 0 1-12.5 7.5L3 20.5l1.5-5.3A8.5 8.5 0 1 1 21 11.5Z"/></svg>`
};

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
  const subtitle = options.subtitle || 'Fiambres · Picadas · Bebidas';
  const showStoreNav = options.showStoreNav !== false;
  const activeNav = options.activeNav || null;
  const showHoursBadge = options.showHoursBadge !== false;
  const inquiryUrl = getInquiryUrl(options.inquiryGreeting);

  let badgeHtml = '';
  let noticeHtml = '';
  if (options.badgeText) {
    badgeHtml = `
      <span class="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-bold text-tan border border-tan/30 shrink-0 tabular-nums">
        <span class="w-1.5 h-1.5 rounded-full bg-tan"></span>
        <span>${escapeHtml(options.badgeText)}</span>
      </span>
    `;
  } else if (showHoursBadge) {
    const status = getStoreOpenStatus(new Date(), getSettings());
    const shortLabel = status.isOpen ? 'Abierto ahora' : 'Cerrado';
    const dotClass = status.isOpen ? 'bg-emerald-400' : 'bg-tan';
    const badgeClass = status.isOpen
      ? 'bg-emerald-500/15 text-emerald-200 border-emerald-400/30'
      : 'bg-white/10 text-tan-hover border-white/15';
    badgeHtml = `
      <span title="${escapeHtml(status.label)}" class="inline-flex items-center gap-1.5 rounded-full ${badgeClass} px-2.5 py-0.5 text-xs font-bold border shrink-0 tabular-nums">
        <span class="w-1.5 h-1.5 rounded-full ${dotClass}"></span>
        <span>${escapeHtml(shortLabel)}</span>
      </span>
    `;
    if (status.notice) {
      noticeHtml = `
        <div class="bg-amber-50 text-amber-950 border-b border-amber-200 px-4 py-1.5 text-center text-xs font-bold">
          ${escapeHtml(status.notice)}
        </div>
      `;
    }
  }

  const desktopNavHtml = showStoreNav ? `
    <nav aria-label="Secciones de la tienda" class="hidden md:flex items-center gap-1.5 bg-white/5 p-1 rounded-xl border border-white/10">
      <a href="/catalogo"
         ${activeNav === 'catalogo' ? 'aria-current="page"' : ''}
         class="inline-flex items-center gap-1.5 min-h-9 rounded-lg px-3.5 text-xs font-bold transition-colors focus-visible:outline-tan ${
           activeNav === 'catalogo'
             ? 'bg-base text-espresso shadow-xs'
             : 'text-tan-hover hover:text-on-dark hover:bg-white/10'
         }">
        ${ICONS.tag}
        <span>Catálogo</span>
      </a>
      <a href="/ofertas"
         ${activeNav === 'ofertas' ? 'aria-current="page"' : ''}
         class="inline-flex items-center gap-1.5 min-h-9 rounded-lg px-3.5 text-xs font-bold transition-colors focus-visible:outline-tan ${
           activeNav === 'ofertas'
             ? 'bg-base text-espresso shadow-xs'
             : 'text-tan-hover hover:text-on-dark hover:bg-white/10'
         }">
        ${ICONS.flame}
        <span>Ofertas y Combos</span>
      </a>
    </nav>
  ` : '';

  const mobileNavHtml = showStoreNav ? `
    <nav aria-label="Secciones de la tienda" class="md:hidden max-w-4xl mx-auto px-4 pb-2.5 flex items-center gap-2">
      <a href="/catalogo"
         ${activeNav === 'catalogo' ? 'aria-current="page"' : ''}
         class="flex-1 inline-flex items-center justify-center gap-1.5 min-h-11 rounded-xl px-3 text-xs font-bold transition-colors focus-visible:outline-tan ${
           activeNav === 'catalogo'
             ? 'bg-base text-espresso shadow-xs'
             : 'bg-white/10 text-tan-hover border border-white/10 hover:bg-white/15 hover:text-on-dark'
         }">
        ${ICONS.tag}
        <span>Catálogo</span>
      </a>
      <a href="/ofertas"
         ${activeNav === 'ofertas' ? 'aria-current="page"' : ''}
         class="flex-1 inline-flex items-center justify-center gap-1.5 min-h-11 rounded-xl px-3 text-xs font-bold transition-colors focus-visible:outline-tan ${
           activeNav === 'ofertas'
             ? 'bg-base text-espresso shadow-xs'
             : 'bg-white/10 text-tan-hover border border-white/10 hover:bg-white/15 hover:text-on-dark'
         }">
        ${ICONS.flame}
        <span>Ofertas y Combos</span>
      </a>
    </nav>
  ` : '';

  const safeLogoHref = escapeHtml(logoHref);
  const safeTitle = escapeHtml(title);
  const safeSubtitle = escapeHtml(subtitle);
  const safeInquiryUrl = escapeHtml(inquiryUrl);

  container.className = 'sticky top-0 z-30 bg-[#141210]/95 backdrop-blur-md text-on-dark border-b border-white/10 shadow-sm selection:bg-tan selection:text-curtain';
  container.innerHTML = `
    ${noticeHtml}
    <div class="max-w-4xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
      <div class="flex items-center gap-3 min-w-0">
        <a href="${safeLogoHref}" class="shrink-0 rounded-xl bg-[#F6F2EA] p-1 ring-1 ring-tan/35 transition-transform hover:scale-105 active:scale-95 focus-visible:outline-tan" title="Ir a la portada">
          <img src="/logo/logo-128.png" width="44" height="44" decoding="async" alt="${safeTitle}" class="w-10 h-10 sm:w-11 sm:h-11 rounded-lg object-contain" />
        </a>
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-2">
            <a href="${safeLogoHref}" class="font-display font-extrabold text-lg sm:text-xl leading-tight truncate text-on-dark tracking-tight hover:text-tan-hover transition-colors focus-visible:outline-tan" title="Ir a la portada">
              ${safeTitle}
            </a>
            ${badgeHtml}
          </div>
          <p class="text-xs text-tan truncate mt-0.5 font-medium">${safeSubtitle}</p>
        </div>
      </div>

      <div class="shrink-0 flex items-center gap-2">
        ${desktopNavHtml}
        <a id="btn-wa-header" href="${safeInquiryUrl}" target="_blank" rel="noopener"
           class="btn-wa-inquiry inline-flex items-center gap-1.5 rounded-xl bg-wa hover:bg-wa-hover active:scale-95 text-white min-h-11 px-3.5 sm:px-4 text-xs font-extrabold shadow-xs transition-all cursor-pointer focus-visible:outline-tan"
           aria-label="Consultar por WhatsApp">
          ${ICONS.whatsapp}
          <span class="hidden sm:inline">WhatsApp</span>
        </a>
      </div>
    </div>
    ${mobileNavHtml}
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
