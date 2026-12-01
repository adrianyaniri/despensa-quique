import { CONFIG } from '../../config.js';
import { getSettings } from '../../services/settings.service.js';
import { showToast } from '../../components/toast.js';

const DEFAULT_PUBLIC_ORIGIN = 'https://despensa-quique.vercel.app';
let activePosterType = 'precios';

function getPublicOrigin() {
  if (CONFIG.CATALOGO_URL) {
    try {
      return new URL(CONFIG.CATALOGO_URL).origin;
    } catch {}
  }
  if (typeof window !== 'undefined' && window.location) {
    const host = window.location.hostname;
    if (host && host !== 'localhost' && host !== '127.0.0.1') {
      return window.location.origin;
    }
  }
  return DEFAULT_PUBLIC_ORIGIN;
}

function getPosterContent(type) {
  const origin = getPublicOrigin();
  const catalogoUrl = CONFIG.CATALOGO_URL || `${origin}/catalogo`;

  const presets = {
    ofertas: {
      rubro: 'Ofertas del día · Combos promocionales',
      qrSrc: '/qr/qr-ofertas-1000px.png',
      title: '¡Escaneá y aprovechá las ofertas de hoy!',
      desc: 'Combos por tiempo limitado. Encargá directo por WhatsApp antes de que se agoten.',
      url: `${origin}/ofertas`
    },
    eventos: {
      rubro: 'Salones y eventos · Bebidas a consignación y picadas',
      qrSrc: '/qr/qr-precios-1000px.png',
      title: 'Portal exclusivo para salones y eventos',
      desc: 'Bebidas a consignación, picadas y packs para eventos. Escaneá y armá tu pedido por WhatsApp.',
      url: `${origin}/eventos`
    },
    instagram: {
      rubro: 'Comunidad · Novedades y promos semanales',
      qrSrc: '/qr/qr-instagram-1000px.png',
      title: '¡Seguinos en Instagram!',
      desc: 'Enterate antes que nadie de ingresos, ofertas relámpago y promos de fin de semana.',
      url: `${origin}/ig`
    },
    precios: {
      rubro: 'Bebidas Frías · Picadas · Fiambres · Almacén',
      qrSrc: '/qr/qr-catalogo-1000px.png',
      title: '¡Escaneá el código QR con tu celular!',
      desc: 'Mirá todos los precios actualizados y armá tu pedido al instante.',
      url: catalogoUrl
    }
  };

  return presets[type] || presets.precios;
}

function formatWhatsAppDisplay(raw) {
  const digits = String(raw || '').trim();
  if (digits.startsWith('549') && digits.length === 13) {
    return `${digits.slice(3, 5)} ${digits.slice(5, 9)}-${digits.slice(9)}`;
  }
  return digits;
}

function setPosterFields(prefix, { negocio, rubro, qrSrc, title, desc, url, waText, igText }) {
  const elNeg = document.getElementById(`${prefix}-negocio`);
  const elRubro = document.getElementById(`${prefix}-rubro`);
  const elQr = document.getElementById(`${prefix}-qr-img`);
  const elTitle = document.getElementById(`${prefix}-title`);
  const elDesc = document.getElementById(`${prefix}-desc`);
  const elUrl = document.getElementById(`${prefix}-url`);
  const elWa = document.getElementById(`${prefix}-wa`);
  const elIg = document.getElementById(`${prefix}-ig`);

  if (elNeg) elNeg.textContent = negocio;
  if (elRubro) elRubro.textContent = rubro;
  if (elQr && elQr.getAttribute('src') !== qrSrc) elQr.src = qrSrc;
  if (elTitle) elTitle.textContent = title;
  if (elDesc) elDesc.textContent = desc;
  if (elUrl) elUrl.textContent = url;
  if (elWa) elWa.textContent = waText;
  if (elIg) elIg.textContent = igText;
}

function updatePreviewTabsUI(activeType) {
  document.querySelectorAll('#poster-preview-tabs [data-poster-type]').forEach(btn => {
    const isActive = btn.getAttribute('data-poster-type') === activeType;
    btn.className = isActive
      ? 'min-h-10 rounded-xl px-3.5 text-xs font-bold bg-espresso text-white cursor-pointer transition-colors'
      : 'min-h-10 rounded-xl px-3.5 text-xs font-bold bg-white border border-line text-ink hover:bg-surface-warm cursor-pointer transition-colors';
  });
}

function waitForImageReady(img, timeoutMs = 3000) {
  if (!img) return Promise.resolve();
  if (img.complete && img.naturalWidth > 0) return Promise.resolve();

  return new Promise(resolve => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      img.removeEventListener('load', done);
      img.removeEventListener('error', done);
      resolve();
    };
    img.addEventListener('load', done);
    img.addEventListener('error', done);
    setTimeout(done, timeoutMs);
  });
}

/**
 * Updates both the live on-screen A4 poster preview and the hidden print template.
 * @param {'precios'|'ofertas'|'eventos'|'instagram'} [type=activePosterType]
 */
export function setupPrintPoster(type = activePosterType) {
  activePosterType = type;

  const s = getSettings();
  const preset = getPosterContent(type);
  const waFormatted = formatWhatsAppDisplay(s.whatsapp_number || CONFIG.WHATSAPP_NUMBER);
  const handle = CONFIG.INSTAGRAM_HANDLE || '@almacen.quique';

  const viewData = {
    negocio: CONFIG.NEGOCIO || 'Despensa Quique',
    rubro: preset.rubro,
    qrSrc: preset.qrSrc,
    title: preset.title,
    desc: preset.desc,
    url: preset.url,
    waText: `WhatsApp: ${waFormatted}`,
    igText: `Instagram: ${handle}`
  };

  setPosterFields('preview', viewData);
  setPosterFields('print', viewData);
  updatePreviewTabsUI(type);
}

/**
 * Initializes live poster preview tabs, print triggers (waiting for QR image load), and link copy helpers.
 */
export function initAdminPosters() {
  document.querySelectorAll('#poster-preview-tabs [data-poster-type]').forEach(btn => {
    btn.addEventListener('click', () => {
      setupPrintPoster(btn.getAttribute('data-poster-type') || 'precios');
    });
  });

  const printBtn = document.getElementById('print-active-poster-btn');
  if (printBtn) {
    printBtn.addEventListener('click', async () => {
      setupPrintPoster(activePosterType);
      await waitForImageReady(document.getElementById('print-qr-img'));
      window.print();
    });
  }

  const copyEventosBtn = document.getElementById('copy-eventos-link-btn');
  if (copyEventosBtn) {
    copyEventosBtn.addEventListener('click', async () => {
      const url = `${getPublicOrigin()}/eventos`;
      try {
        await navigator.clipboard.writeText(url);
        showToast('Enlace /eventos copiado para salones');
      } catch {
        showToast('Copiá el enlace: ' + url);
      }
    });
  }

  setupPrintPoster(activePosterType);
  window.addEventListener('beforeprint', () => setupPrintPoster(activePosterType));
}
