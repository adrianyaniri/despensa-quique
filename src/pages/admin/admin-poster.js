import { CONFIG } from '../../config.js';
import { getSettings } from '../../services/settings.service.js';
import { showToast } from '../../components/toast.js';

let activePosterType = 'precios';

/**
 * Updates DOM elements in the printable A4 poster container.
 * @param {'precios'|'ofertas'|'eventos'} [type=activePosterType]
 */
export function setupPrintPoster(type = activePosterType) {
  activePosterType = type;

  const s = getSettings();
  const printNegocio = document.getElementById('print-negocio');
  const printRubro = document.getElementById('print-rubro');
  const printQrImg = document.getElementById('print-qr-img');
  const printTitle = document.getElementById('print-title');
  const printDesc = document.getElementById('print-desc');
  const printUrl = document.getElementById('print-url');
  const printWa = document.getElementById('print-wa');
  const printIg = document.getElementById('print-ig');

  if (printNegocio) printNegocio.textContent = CONFIG.NEGOCIO || 'Despensa Quique';

  if (type === 'ofertas') {
    if (printRubro) printRubro.textContent = '🔥 OFERTAS DEL DÍA • COMBOS PROMOCIONALES';
    if (printQrImg) printQrImg.src = '/qr/qr-ofertas-1000px.png';
    if (printTitle) printTitle.textContent = '¡ESCANEÁ Y APROVECHÁ LAS OFERTAS DE HOY!';
    if (printDesc) printDesc.textContent = 'Combos por tiempo limitado. Encargá directo por WhatsApp antes de que se agoten.';
    if (printUrl) printUrl.textContent = window.location.origin + '/ofertas';
  } else if (type === 'eventos') {
    const eventosUrl = window.location.origin + '/eventos';
    if (printRubro) printRubro.textContent = '🎉 SALONES Y EVENTOS • BEBIDAS A CONSIGNACIÓN Y PICADAS';
    if (printQrImg) printQrImg.src = '/qr/qr-precios-1000px.png';
    if (printTitle) printTitle.textContent = 'PORTAL EXCLUSIVO PARA SALONES Y EVENTOS';
    if (printDesc) printDesc.textContent = 'Bebidas a consignación, picadas y packs para eventos. Escaneá y armá tu pedido por WhatsApp.';
    if (printUrl) printUrl.textContent = eventosUrl;
  } else {
    const catalogoUrl = CONFIG.CATALOGO_URL || (window.location.origin + '/catalogo');
    if (printRubro) printRubro.textContent = 'Bebidas Frías • Picadas • Fiambres • Almacén';
    if (printQrImg) {
      printQrImg.src = `https://api.qrserver.com/v1/create-qr-code/?size=600x600&data=${encodeURIComponent(catalogoUrl)}&ecc=H&margin=12`;
    }
    if (printTitle) printTitle.textContent = '¡Escaneá el código QR con tu celular!';
    if (printDesc) printDesc.textContent = 'Mirá todos los precios actualizados y armá tu pedido al instante';
    if (printUrl) printUrl.textContent = catalogoUrl;
  }

  if (printWa) {
    const rawNumber = String(s.whatsapp_number || CONFIG.WHATSAPP_NUMBER || '').trim();
    let formattedNumber = rawNumber;
    if (rawNumber.startsWith('549') && rawNumber.length === 13) {
      const area = rawNumber.slice(3, 5);
      const p1 = rawNumber.slice(5, 9);
      const p2 = rawNumber.slice(9);
      formattedNumber = `${area} ${p1}-${p2}`;
    }
    printWa.textContent = `✆ WhatsApp: ${formattedNumber}`;
  }

  if (printIg) {
    const handle = CONFIG.INSTAGRAM_HANDLE || '@almacen.quique';
    printIg.textContent = `📷 Instagram: ${handle}`;
  }
}

/**
 * Initializes poster preview buttons, link copy helpers, and print triggers.
 */
export function initAdminPosters() {
  const printPreciosBtn = document.getElementById('print-poster-precios-btn');
  const printOfertasBtn = document.getElementById('print-poster-ofertas-btn');
  const printEventosBtn = document.getElementById('print-poster-eventos-btn');
  const copyEventosBtn = document.getElementById('copy-eventos-link-btn');

  if (printPreciosBtn) {
    printPreciosBtn.addEventListener('click', () => {
      setupPrintPoster('precios');
      window.print();
    });
  }

  if (printOfertasBtn) {
    printOfertasBtn.addEventListener('click', () => {
      setupPrintPoster('ofertas');
      window.print();
    });
  }

  if (printEventosBtn) {
    printEventosBtn.addEventListener('click', () => {
      setupPrintPoster('eventos');
      window.print();
    });
  }

  if (copyEventosBtn) {
    copyEventosBtn.addEventListener('click', async () => {
      const url = window.location.origin + '/eventos';
      try {
        await navigator.clipboard.writeText(url);
        showToast('Enlace /eventos copiado para salones');
      } catch {
        showToast('Copiá el enlace: ' + url);
      }
    });
  }

  window.addEventListener('beforeprint', () => setupPrintPoster(activePosterType));
}
