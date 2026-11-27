import { getInquiryUrl } from './services/whatsapp.service.js';
import { syncSettings, getSettings } from './services/settings.service.js';
import { STORE_INFO, getStoreOpenStatus } from './utils/hours.js';
import { escapeHtml } from './utils/html.js';
import { CONFIG } from './config.js';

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
      ? 'inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-[11px] font-bold text-emerald-800'
      : 'inline-flex items-center gap-1.5 rounded-full bg-stone-200/70 border border-stone-300/70 px-3 py-1 text-[11px] font-bold text-stone-700';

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

updateLandingLinks();
renderStoreHoursAndLocation();
syncSettings(() => {
  updateLandingLinks();
  renderStoreHoursAndLocation();
});
