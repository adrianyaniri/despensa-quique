import { CONFIG } from '../config.js';
import { getSettings } from '../services/settings.service.js';
import { STORE_INFO, getStoreOpenStatus } from '../utils/hours.js';
import { escapeHtml } from '../utils/html.js';

const FOOTER_ICONS = {
  pin: `<svg class="w-4 h-4 text-tan-ink shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 1 1 13 0c0 5.4-6.5 11-6.5 11Z"/><circle cx="12" cy="10" r="2.25"/></svg>`,
  instagram: `<svg class="w-5 h-5 text-espresso shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="0.8" fill="currentColor" stroke="none"/></svg>`,
  share: `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.368 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z"/></svg>`,
  external: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8"/></svg>`,
  arrowRight: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>`
};

/**
 * Mounts the standardized store footer into `#site-footer`.
 *
 * @param {object} [options]
 * @param {string} [options.instagramNotice] - subtitle on Instagram card
 * @param {boolean} [options.showShareCard=true] - whether to include the share card
 * @param {boolean} [options.showLocationCard=true] - whether to include address & hours card
 * @param {boolean} [options.showPortalLink=true] - whether to show "Ir a la Portada" link
 * @param {string} [options.copyrightText] - copyright line at the bottom
 */
export function initFooter(options = {}) {
  const container = document.getElementById('site-footer');
  if (!container) return;

  const instagramNotice = escapeHtml(options.instagramNotice || 'Seguinos para ver novedades y ofertas diarias');
  const showShare = options.showShareCard !== false;
  const showLocation = options.showLocationCard !== false;
  const showPortalLink = options.showPortalLink !== false;
  const copyright = escapeHtml(options.copyrightText || '© Despensa Quique — Todos los derechos reservados.');
  const igHandle = escapeHtml(CONFIG.INSTAGRAM_HANDLE || '@almacen.quique');
  const igUrl = escapeHtml(CONFIG.INSTAGRAM_URL || '/ig');

  const status = getStoreOpenStatus(new Date(), getSettings());
  const schedule = STORE_INFO.schedules[status.season] || STORE_INFO.schedules.winter;

  container.className = 'bg-base border-t border-line mt-auto';
  container.innerHTML = `
    <div class="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-4">
      <div class="grid grid-cols-1 ${showLocation && showShare ? 'lg:grid-cols-2' : ''} gap-4">
        ${showLocation ? `
          <div class="p-4 sm:p-5 rounded-2xl bg-white border border-line flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left shadow-2xs">
            <div class="min-w-0 space-y-1">
              <p class="font-bold text-sm text-espresso inline-flex items-center justify-center sm:justify-start gap-1.5">
                ${FOOTER_ICONS.pin}
                <span>${escapeHtml(STORE_INFO.address)}</span>
              </p>
              <p class="text-xs text-muted tabular-nums">${escapeHtml(status.label)} · Lun a Sáb ${escapeHtml(schedule.morning)} y ${escapeHtml(schedule.afternoon)}</p>
            </div>
            <a href="${escapeHtml(STORE_INFO.mapsUrl)}" target="_blank" rel="noopener"
               class="inline-flex items-center gap-1.5 rounded-xl bg-surface-warm hover:bg-tan-light active:scale-95 text-espresso border border-line px-4 min-h-11 text-xs font-bold shadow-2xs transition-all shrink-0">
              <span>Cómo llegar</span>
              ${FOOTER_ICONS.external}
            </a>
          </div>
        ` : ''}

        ${showShare ? `
          <div class="p-4 sm:p-5 rounded-2xl bg-white border border-line flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left shadow-2xs">
            <div class="min-w-0 space-y-1">
              <p class="font-bold text-sm text-espresso">¿Armás una juntada o una picada?</p>
              <p class="text-xs text-muted">Compartí el catálogo de Despensa Quique para elegir juntos.</p>
            </div>
            <button type="button" class="btn-share-trigger inline-flex items-center gap-1.5 rounded-xl bg-surface-warm hover:bg-tan-light active:scale-95 text-espresso border border-line px-4 min-h-11 text-xs font-bold shadow-2xs transition-all shrink-0 cursor-pointer">
              ${FOOTER_ICONS.share}
              <span>Compartir</span>
            </button>
          </div>
        ` : ''}
      </div>

      <!-- Tarjeta Oficial de Instagram -->
      <div class="p-4 sm:p-5 rounded-2xl bg-white border border-line flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left shadow-2xs">
        <div class="flex items-center gap-3.5 min-w-0">
          <div class="w-11 h-11 rounded-xl bg-surface-warm border border-line flex items-center justify-center shrink-0">
            ${FOOTER_ICONS.instagram}
          </div>
          <div class="min-w-0">
            <p id="ig-handle" class="font-bold text-sm text-espresso truncate">Instagram ${igHandle}</p>
            <p class="text-xs text-muted truncate">${instagramNotice}</p>
          </div>
        </div>
        <a id="ig-btn" href="${igUrl}" target="_blank" rel="noopener"
           class="inline-flex items-center gap-1.5 rounded-xl bg-espresso hover:bg-curtain active:scale-95 text-white px-4 min-h-11 text-xs font-bold shadow-xs transition-all shrink-0">
          <span>Abrir Instagram</span>
          <span class="text-tan">${FOOTER_ICONS.external}</span>
        </a>
      </div>

      <!-- Derechos Reservados y Enlaces -->
      <div class="pt-3 border-t border-line text-center text-xs text-muted flex flex-col sm:flex-row items-center justify-between gap-2">
        <p>${copyright}</p>
        <div class="flex items-center gap-4">
          <a href="/admin" class="inline-flex items-center min-h-11 text-muted hover:text-espresso font-semibold transition-colors">
            Acceso Admin
          </a>
          ${showPortalLink ? `
            <a href="/" class="inline-flex items-center gap-1 min-h-11 text-tan-ink hover:text-espresso font-semibold transition-colors">
              <span>Ir a la Portada</span>
              ${FOOTER_ICONS.arrowRight}
            </a>
          ` : ''}
        </div>
      </div>
    </div>
  `;
}
