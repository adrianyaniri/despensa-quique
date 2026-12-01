import {
  cartStore,
  formatGrams,
  getItemSubtotal,
  getCustomerPrefs,
  saveCustomerPrefs
} from '../state/cart.state.js';
import { formatPrice } from '../utils/formatters.js';
import { escapeHtml } from '../utils/html.js';
import { checkoutViaWhatsApp } from '../services/whatsapp.service.js';
import { recordWhatsAppOrder } from '../services/orders.service.js';
import { showToast } from './toast.js';

const DRAWER_ICONS = {
  bag: `<svg class="w-4 h-4 text-tan shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>`,
  whatsapp: `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.5 8.5 0 0 1-12.5 7.5L3 20.5l1.5-5.3A8.5 8.5 0 1 1 21 11.5Z"/></svg>`,
  store: `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7"/><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4"/><path d="M2 7h20"/><path d="M22 7v3a2 2 0 0 1-2 2a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 16 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 12 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 8 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 4 12a2 2 0 0 1-2-2V7"/></svg>`,
  delivery: `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></svg>`,
  repeat: `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>`,
  arrowRight: `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>`,
  close: `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>`
};

const EVENTOS_PREFS_KEY = 'quique_eventos_prefs_v1';

function getLocalIsoDate(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getEventosPrefs() {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(EVENTOS_PREFS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveEventosPrefs(prefs) {
  try {
    if (typeof localStorage === 'undefined' || !prefs) return;
    const current = getEventosPrefs();
    localStorage.setItem(EVENTOS_PREFS_KEY, JSON.stringify({ ...current, ...prefs }));
  } catch {}
}

/**
 * Ensures floating cart bar and dialog modal elements exist in the DOM.
 * Supports both 'tienda' (general store) and 'eventos' (salon consignment) modes.
 */
function ensureCartDomElements({
  title = 'Tu Pedido',
  subtitle = 'Revisá los items antes de enviar',
  mode = 'tienda'
}) {
  const safeTitle = escapeHtml(title);
  const safeSubtitle = escapeHtml(subtitle);
  const isEventos = mode === 'eventos';

  if (!document.getElementById('cart-bar')) {
    const bar = document.createElement('div');
    bar.id = 'cart-bar';
    bar.className = 'cart-bar cart-bar-hidden fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-4 right-4 z-40 max-w-2xl mx-auto bg-[#141210] text-on-dark rounded-2xl p-3 sm:p-3.5 shadow-2xl flex items-center justify-between cursor-pointer border border-white/10 selection:bg-tan selection:text-curtain';
    bar.innerHTML = `
      <div class="flex items-center gap-3 min-w-0">
        <span class="w-10 h-10 rounded-xl bg-white/10 border border-white/10 flex items-center justify-center shrink-0">
          ${DRAWER_ICONS.bag}
        </span>
        <div class="min-w-0">
          <p id="cart-badge" class="text-xs font-bold leading-tight truncate tabular-nums text-tan-hover">0 productos</p>
          <span id="cart-total" class="font-extrabold text-[1rem] text-emerald-400 tabular-nums">$0</span>
        </div>
      </div>
      <div class="flex items-center gap-2 shrink-0">
        <button type="button" class="rounded-xl bg-wa hover:bg-wa-hover active:scale-95 text-white min-h-11 px-4 text-xs font-extrabold shadow-md flex items-center gap-1.5 cursor-pointer transition-all focus-visible:outline-tan">
          <span>Revisar pedido</span>
          ${DRAWER_ICONS.arrowRight}
        </button>
      </div>
    `;
    document.body.appendChild(bar);
  }

  if (!document.getElementById('cart-modal')) {
    const modal = document.createElement('dialog');
    modal.id = 'cart-modal';
    modal.className = 'rounded-3xl border border-line p-0 backdrop:bg-ink/45 shadow-2xl max-w-lg w-[94vw] mx-auto bg-white text-ink overflow-hidden';

    const formFieldsHtml = isEventos ? `
      <div>
        <label for="checkout-name" class="block text-xs font-bold text-stone-600 mb-1">Salón / Organizador <span class="text-muted font-normal">(obligatorio)</span></label>
        <input type="text" id="checkout-name" required maxlength="80" autocomplete="organization" aria-describedby="checkout-name-error" class="w-full rounded-xl border border-line min-h-11 px-3 py-2.5 text-[1rem] sm:text-sm text-ink" placeholder="Ej: Salón Los Pinos / Laura">
        <p id="checkout-name-error" class="hidden text-xs font-semibold text-red-700 mt-1" role="alert">Ingresá el nombre del salón u organizador.</p>
      </div>
      <div>
        <span class="block text-xs font-bold text-stone-600 mb-1.5">¿Cuándo es el evento?</span>
        <div class="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Fecha del evento">
          <label class="flex items-center justify-center rounded-xl border border-line bg-surface-warm has-[:checked]:bg-espresso has-[:checked]:text-white has-[:checked]:border-espresso min-h-11 px-2 text-xs font-bold cursor-pointer transition-all">
            <input type="radio" name="checkout-event-when" value="hoy" checked class="sr-only">
            <span>Hoy</span>
          </label>
          <label class="flex items-center justify-center rounded-xl border border-line bg-surface-warm has-[:checked]:bg-espresso has-[:checked]:text-white has-[:checked]:border-espresso min-h-11 px-2 text-xs font-bold cursor-pointer transition-all">
            <input type="radio" name="checkout-event-when" value="manana" class="sr-only">
            <span>Mañana</span>
          </label>
          <label class="flex items-center justify-center rounded-xl border border-line bg-surface-warm has-[:checked]:bg-espresso has-[:checked]:text-white has-[:checked]:border-espresso min-h-11 px-2 text-xs font-bold cursor-pointer transition-all">
            <input type="radio" name="checkout-event-when" value="otra" class="sr-only">
            <span>Otra fecha</span>
          </label>
        </div>
        <div id="checkout-event-date-wrap" class="hidden mt-2">
          <label for="checkout-event-date" class="sr-only">Elegí la fecha del evento (opcional)</label>
          <input type="date" id="checkout-event-date" min="${getLocalIsoDate(0)}" class="w-full rounded-xl border border-line min-h-11 px-3 py-2.5 text-[1rem] sm:text-sm text-ink bg-white">
          <p class="text-[11px] text-muted mt-1">Opcional — podés dejarlo vacío y coordinar por WhatsApp.</p>
        </div>
      </div>
      <div>
        <label for="checkout-address" class="block text-xs font-bold text-stone-600 mb-1">Dirección del salón / entrega <span class="text-muted font-normal">(opcional)</span></label>
        <input type="text" id="checkout-address" maxlength="120" class="w-full rounded-xl border border-line min-h-11 px-3 py-2.5 text-[1rem] sm:text-sm text-ink" placeholder="Calle, altura y localidad">
      </div>
      <div>
        <span class="block text-xs font-bold text-stone-600 mb-1.5">Medio de Pago</span>
        <div class="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Medio de pago">
          <label class="flex items-center justify-center rounded-xl border border-line bg-surface-warm has-[:checked]:bg-espresso has-[:checked]:text-white has-[:checked]:border-espresso min-h-11 px-3 text-xs font-bold cursor-pointer transition-all">
            <input type="radio" name="checkout-payment-radio" value="transferencia" checked class="sr-only">
            <span>Transferencia / Alias</span>
          </label>
          <label class="flex items-center justify-center rounded-xl border border-line bg-surface-warm has-[:checked]:bg-espresso has-[:checked]:text-white has-[:checked]:border-espresso min-h-11 px-3 text-xs font-bold cursor-pointer transition-all">
            <input type="radio" name="checkout-payment-radio" value="efectivo" class="sr-only">
            <span>Efectivo</span>
          </label>
        </div>
      </div>
      <div>
        <label for="checkout-notes" class="block text-xs font-bold text-stone-600 mb-1">Notas del evento <span class="text-muted font-normal">(opcional)</span></label>
        <textarea id="checkout-notes" rows="2" maxlength="200" class="w-full rounded-xl border border-line px-3 py-2 text-[1rem] sm:text-sm text-ink resize-none" placeholder="Horario de entrega, cantidad de invitados, aclaraciones..."></textarea>
      </div>
    ` : `
      <div>
        <label for="checkout-name" class="block text-xs font-bold text-stone-600 mb-1">Nombre y Apellido <span class="text-muted font-normal">(obligatorio)</span></label>
        <input type="text" id="checkout-name" required maxlength="80" autocomplete="name" aria-describedby="checkout-name-error" class="w-full rounded-xl border border-line min-h-11 px-3 py-2.5 text-[1rem] sm:text-sm text-ink" placeholder="Ej: Juan Pérez">
        <p id="checkout-name-error" class="hidden text-xs font-semibold text-red-700 mt-1" role="alert">Ingresá tu nombre y apellido para enviar el pedido.</p>
      </div>
      <div>
        <span class="block text-xs font-bold text-stone-600 mb-1.5">Modalidad de Entrega</span>
        <div class="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Modalidad de entrega">
          <label class="flex items-center justify-center gap-1.5 rounded-xl border border-line bg-surface-warm has-[:checked]:bg-espresso has-[:checked]:text-white has-[:checked]:border-espresso min-h-11 px-3 text-xs font-bold cursor-pointer transition-all">
            <input type="radio" name="checkout-fulfillment" value="retiro" checked class="sr-only">
            ${DRAWER_ICONS.store}
            <span>Retiro en local</span>
          </label>
          <label class="flex items-center justify-center gap-1.5 rounded-xl border border-line bg-surface-warm has-[:checked]:bg-espresso has-[:checked]:text-white has-[:checked]:border-espresso min-h-11 px-3 text-xs font-bold cursor-pointer transition-all">
            <input type="radio" name="checkout-fulfillment" value="envio" class="sr-only">
            ${DRAWER_ICONS.delivery}
            <span>Envío a domicilio</span>
          </label>
        </div>
      </div>
      <div id="checkout-address-wrap" class="hidden">
        <label for="checkout-address" class="block text-xs font-bold text-stone-600 mb-1">Dirección de entrega <span class="text-muted font-normal">(obligatorio para envío)</span></label>
        <input type="text" id="checkout-address" maxlength="120" autocomplete="street-address" aria-describedby="checkout-address-error" class="w-full rounded-xl border border-line min-h-11 px-3 py-2.5 text-[1rem] sm:text-sm text-ink" placeholder="Ej: Gibraltar 1051, entre...">
        <p id="checkout-address-error" class="hidden text-xs font-semibold text-red-700 mt-1" role="alert">Indicá la dirección para el envío.</p>
      </div>
      <div>
        <span class="block text-xs font-bold text-stone-600 mb-1.5">Medio de Pago</span>
        <div class="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Medio de pago">
          <label class="flex items-center justify-center rounded-xl border border-line bg-surface-warm has-[:checked]:bg-espresso has-[:checked]:text-white has-[:checked]:border-espresso min-h-11 px-3 text-xs font-bold cursor-pointer transition-all">
            <input type="radio" name="checkout-payment-radio" value="efectivo" checked class="sr-only">
            <span>Efectivo</span>
          </label>
          <label class="flex items-center justify-center rounded-xl border border-line bg-surface-warm has-[:checked]:bg-espresso has-[:checked]:text-white has-[:checked]:border-espresso min-h-11 px-3 text-xs font-bold cursor-pointer transition-all">
            <input type="radio" name="checkout-payment-radio" value="transferencia" class="sr-only">
            <span>Transferencia / Alias</span>
          </label>
        </div>
      </div>
      <div>
        <label for="checkout-notes" class="block text-xs font-bold text-stone-600 mb-1">Aclaraciones / notas <span class="text-muted font-normal">(opcional)</span></label>
        <textarea id="checkout-notes" rows="2" maxlength="200" class="w-full rounded-xl border border-line px-3 py-2 text-[1rem] sm:text-sm text-ink resize-none" placeholder="Ej: Fetas finas, horario aproximado, timbre..."></textarea>
      </div>
    `;

    modal.innerHTML = `
      <div class="flex flex-col max-h-[88dvh]">
        <div class="shrink-0 px-5 sm:px-6 pt-5 pb-3 border-b border-line bg-white space-y-3">
          <div class="flex items-center justify-between gap-2">
            <div class="min-w-0">
              <h3 class="font-display font-extrabold text-lg text-espresso">${safeTitle}</h3>
              <p class="text-xs text-muted">${safeSubtitle}</p>
            </div>
            <button id="close-cart-btn" type="button" aria-label="Cerrar pedido" class="text-muted hover:text-ink size-11 -mr-2 inline-flex items-center justify-center rounded-xl cursor-pointer">${DRAWER_ICONS.close}</button>
          </div>

          <div id="cart-stepper" class="grid grid-cols-2 gap-1.5" role="tablist" aria-label="Pasos del pedido">
            <button type="button" id="cart-tab-step1" data-cart-step="1" role="tab" aria-selected="true"
              class="min-h-11 rounded-xl px-3 text-xs font-bold transition-colors cursor-pointer bg-espresso text-white">
              1. Productos (<span id="cart-step-count">0</span>)
            </button>
            <button type="button" id="cart-tab-step2" data-cart-step="2" role="tab" aria-selected="false"
              class="min-h-11 rounded-xl px-3 text-xs font-bold transition-colors cursor-pointer bg-surface-warm text-espresso hover:bg-tan-light">
              2. Datos y envío
            </button>
          </div>
        </div>

        <div id="cart-modal-body" class="flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 py-3">
          <div id="cart-step-items">
            <div id="cart-modal-items" class="divide-y divide-line"></div>
          </div>

          <div id="cart-step-form" class="hidden space-y-3 pb-1">
            <div class="flex items-center justify-between gap-2 pb-2.5 border-b border-line text-xs">
              <span id="cart-form-summary" class="font-bold text-espresso tabular-nums">0 productos · $0</span>
              <button type="button" id="btn-edit-cart-items" class="font-bold text-tan-ink hover:text-espresso underline underline-offset-4 cursor-pointer min-h-11 px-1 inline-flex items-center">
                Editar lista
              </button>
            </div>
            ${formFieldsHtml}
          </div>
        </div>

        <div id="cart-modal-footer-section" class="shrink-0 border-t border-line bg-surface-warm/60 px-5 sm:px-6 py-3.5 space-y-2.5">
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold text-stone-600">Total estimado:</span>
            <span id="cart-modal-total" class="font-extrabold text-lg text-espresso tabular-nums">$0</span>
          </div>

          <div id="cart-footer-step1" class="flex items-center gap-2.5">
            <button id="clear-cart-btn" type="button" class="inline-flex items-center min-h-11 px-2 text-xs text-muted hover:text-rose-700 font-semibold underline cursor-pointer shrink-0">
              Vaciar
            </button>
            <button id="btn-go-checkout-step" type="button"
              class="flex-1 rounded-xl bg-espresso hover:bg-curtain active:scale-95 text-white min-h-12 px-4 text-xs font-extrabold flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer">
              <span>Continuar a datos</span>
              ${DRAWER_ICONS.arrowRight}
            </button>
          </div>

          <div id="cart-footer-step2" class="hidden flex items-center gap-2">
            <button id="btn-back-items-step" type="button"
              class="shrink-0 rounded-xl bg-white hover:bg-surface-warm border border-line text-espresso min-h-12 px-3.5 text-xs font-bold transition-all cursor-pointer">
              ← Volver
            </button>
            <button id="checkout-btn" type="button"
              class="flex-1 rounded-xl bg-wa hover:bg-wa-hover active:scale-95 text-white min-h-12 px-4 text-xs font-extrabold flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer">
              ${DRAWER_ICONS.whatsapp}
              <span>Enviar por WhatsApp</span>
            </button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  }
}

/**
 * Initializes the unified Cart Drawer & Floating Bar.
 */
export function initCartDrawer(options = {}) {
  const store = options.store || cartStore;
  const mode = options.mode === 'eventos' ? 'eventos' : 'tienda';
  const itemLabelSingular = options.itemTypeLabel || 'producto';
  const itemLabelPlural = options.itemTypeLabelPlural || 'productos';
  const onCartChange = options.onCartChange;

  ensureCartDomElements({
    title: options.modalTitle,
    subtitle: options.modalSubtitle,
    mode
  });

  const cartBar = document.getElementById('cart-bar');
  const cartBadge = document.getElementById('cart-badge');
  const cartTotal = document.getElementById('cart-total');
  const cartModal = document.getElementById('cart-modal');
  const modalBody = document.getElementById('cart-modal-body');
  const stepperEl = document.getElementById('cart-stepper');
  const tabStep1 = document.getElementById('cart-tab-step1');
  const tabStep2 = document.getElementById('cart-tab-step2');
  const stepCountEl = document.getElementById('cart-step-count');
  const stepItemsEl = document.getElementById('cart-step-items');
  const stepFormEl = document.getElementById('cart-step-form');
  const formSummaryEl = document.getElementById('cart-form-summary');
  const editCartItemsBtn = document.getElementById('btn-edit-cart-items');
  const footerStep1 = document.getElementById('cart-footer-step1');
  const footerStep2 = document.getElementById('cart-footer-step2');
  const goCheckoutStepBtn = document.getElementById('btn-go-checkout-step');
  const backItemsStepBtn = document.getElementById('btn-back-items-step');
  const modalList = document.getElementById('cart-modal-items');
  const modalTotal = document.getElementById('cart-modal-total');
  const footerSection = document.getElementById('cart-modal-footer-section');
  const closeBtn = document.getElementById('close-cart-btn');
  const checkoutBtn = document.getElementById('checkout-btn');
  const clearBtn = document.getElementById('clear-cart-btn');
  const nameInput = document.getElementById('checkout-name');
  const nameError = document.getElementById('checkout-name-error');
  const addressWrap = document.getElementById('checkout-address-wrap');
  const addressInput = document.getElementById('checkout-address');
  const addressError = document.getElementById('checkout-address-error');
  const eventDateWrap = document.getElementById('checkout-event-date-wrap');
  const eventDateInput = document.getElementById('checkout-event-date');
  const notesInput = document.getElementById('checkout-notes');
  let activeStep = 1;
  let isSubmitting = false;

  if (mode === 'tienda') {
    const prefs = getCustomerPrefs();
    if (nameInput && prefs.name && !nameInput.value) nameInput.value = prefs.name;
    if (addressInput && prefs.address && !addressInput.value) addressInput.value = prefs.address;
    if (prefs.payment) {
      const payRadio = document.querySelector(`input[name="checkout-payment-radio"][value="${CSS.escape(prefs.payment)}"]`);
      if (payRadio) payRadio.checked = true;
    }
    if (prefs.fulfillment === 'envio') {
      const envioRadio = document.querySelector('input[name="checkout-fulfillment"][value="envio"]');
      if (envioRadio) envioRadio.checked = true;
    }
  } else {
    const prefs = getEventosPrefs();
    if (nameInput && prefs.name && !nameInput.value) nameInput.value = prefs.name;
    if (addressInput && prefs.address && !addressInput.value) addressInput.value = prefs.address;
    if (prefs.payment) {
      const payRadio = document.querySelector(`input[name="checkout-payment-radio"][value="${CSS.escape(prefs.payment)}"]`);
      if (payRadio) payRadio.checked = true;
    }
  }

  function getSelectedFulfillment() {
    if (mode === 'eventos') return 'consignacion';
    const checked = document.querySelector('input[name="checkout-fulfillment"]:checked');
    return checked?.value === 'envio' ? 'envio' : 'retiro';
  }

  function getSelectedPayment() {
    const checked = document.querySelector('input[name="checkout-payment-radio"]:checked');
    return checked?.value || (mode === 'eventos' ? 'transferencia' : 'efectivo');
  }

  function getSelectedEventWhen() {
    const checked = document.querySelector('input[name="checkout-event-when"]:checked');
    return checked?.value || 'hoy';
  }

  function syncEventWhenUI() {
    if (!eventDateWrap || mode !== 'eventos') return;
    const isCustomDate = getSelectedEventWhen() === 'otra';
    eventDateWrap.classList.toggle('hidden', !isCustomDate);
  }
  syncEventWhenUI();

  document.querySelectorAll('input[name="checkout-event-when"]').forEach(radio => {
    radio.addEventListener('change', syncEventWhenUI);
  });

  function setStep(nextStep) {
    activeStep = nextStep === 2 ? 2 : 1;
    const isStep1 = activeStep === 1;

    stepItemsEl?.classList.toggle('hidden', !isStep1);
    stepFormEl?.classList.toggle('hidden', isStep1);
    footerStep1?.classList.toggle('hidden', !isStep1);
    footerStep2?.classList.toggle('hidden', isStep1);

    if (tabStep1 && tabStep2) {
      tabStep1.setAttribute('aria-selected', String(isStep1));
      tabStep2.setAttribute('aria-selected', String(!isStep1));
      tabStep1.className = `min-h-11 rounded-xl px-3 text-xs font-bold transition-colors cursor-pointer ${
        isStep1 ? 'bg-espresso text-white' : 'bg-surface-warm text-espresso hover:bg-tan-light'
      }`;
      tabStep2.className = `min-h-11 rounded-xl px-3 text-xs font-bold transition-colors cursor-pointer ${
        !isStep1 ? 'bg-espresso text-white' : 'bg-surface-warm text-espresso hover:bg-tan-light'
      }`;
    }

    if (modalBody) modalBody.scrollTop = 0;
  }

  tabStep1?.addEventListener('click', () => setStep(1));
  tabStep2?.addEventListener('click', () => setStep(2));
  editCartItemsBtn?.addEventListener('click', () => setStep(1));
  goCheckoutStepBtn?.addEventListener('click', () => {
    setStep(2);
    if (nameInput && !nameInput.value.trim()) {
      nameInput.focus({ preventScroll: true });
    }
  });
  backItemsStepBtn?.addEventListener('click', () => setStep(1));

  function syncFulfillmentUI() {
    if (!addressWrap || mode === 'eventos') return;
    const isDelivery = getSelectedFulfillment() === 'envio';
    addressWrap.classList.toggle('hidden', !isDelivery);
    if (!isDelivery) {
      addressError?.classList.add('hidden');
      addressInput?.removeAttribute('aria-invalid');
      addressInput?.classList.remove('border-red-600');
    }
  }
  syncFulfillmentUI();

  document.querySelectorAll('input[name="checkout-fulfillment"]').forEach(radio => {
    radio.addEventListener('change', syncFulfillmentUI);
  });

  function openModal() {
    if (cartModal && !cartModal.open) {
      setStep(1);
      renderModal(store.getSnapshot());
      cartModal.showModal();
    }
  }

  function closeModal() {
    if (cartModal && cartModal.open) cartModal.close();
  }

  function clearFieldError(inputEl, errorEl) {
    errorEl?.classList.add('hidden');
    inputEl?.removeAttribute('aria-invalid');
    inputEl?.classList.remove('border-red-600');
  }

  function renderModal(snapshot) {
    if (!modalList) return;

    const active = document.activeElement;
    let focused = null;
    if (active && modalList.contains(active)) {
      const incId = active.getAttribute('data-modal-inc');
      const decId = active.getAttribute('data-modal-dec');
      if (incId) focused = { id: incId, action: 'inc' };
      else if (decId) focused = { id: decId, action: 'dec' };
    }

    if (snapshot.isEmpty) {
      setStep(1);
      stepperEl?.classList.add('hidden');
      const lastOrder = store.getLastOrder();
      modalList.innerHTML = `
        <div class="text-center py-6 space-y-3">
          <p class="text-xs text-muted">Tu pedido de ${escapeHtml(itemLabelPlural)} está vacío.</p>
          ${lastOrder ? `
            <button type="button" id="btn-modal-repeat-order"
              class="inline-flex items-center justify-center gap-1.5 rounded-xl bg-surface-warm hover:bg-tan-light border border-line text-espresso min-h-11 px-4 text-xs font-bold transition-all cursor-pointer">
              ${DRAWER_ICONS.repeat}
              <span>Repetir último pedido (${formatPrice(lastOrder.total)})</span>
            </button>
          ` : ''}
        </div>
      `;
      if (modalTotal) modalTotal.textContent = '$0';
      if (footerSection) footerSection.classList.add('hidden');
      return;
    }

    stepperEl?.classList.remove('hidden');
    if (stepCountEl) stepCountEl.textContent = String(snapshot.totalCount);
    if (formSummaryEl) {
      const countText = `${snapshot.totalCount} ${snapshot.totalCount === 1 ? itemLabelSingular : itemLabelPlural}`;
      formSummaryEl.textContent = `${countText} · ${formatPrice(snapshot.totalPrice)}`;
    }
    if (footerSection) footerSection.classList.remove('hidden');
    if (modalTotal) modalTotal.textContent = formatPrice(snapshot.totalPrice);

    modalList.innerHTML = snapshot.items.map(item => {
      const isKg = item.unit === 'kg';
      const maxStock = item.maxStock || Infinity;
      const safeId = escapeHtml(item.id);
      const safeTitle = escapeHtml(item.title);
      const unitLabel = isKg ? `${formatPrice(item.price)} /kg` : `${formatPrice(item.price)} c/u`;
      const qtyDisplay = isKg ? formatGrams(item.grams) : String(item.qty);
      const subtotal = getItemSubtotal(item);
      const atMax = !isKg && item.qty >= maxStock;
      const modeTagHtml = mode === 'eventos'
        ? (item.salonMode === 'directa'
            ? '<span class="ml-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-950 text-[10px] font-bold">Directa</span>'
            : item.salonMode === 'consignacion'
              ? '<span class="ml-1.5 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 text-[10px] font-bold">Consig.</span>'
              : item.salonMode === 'oferta'
                ? '<span class="ml-1.5 px-1.5 py-0.5 rounded bg-tan-light text-espresso text-[10px] font-bold">Pack</span>'
                : '')
        : '';

      return `
        <div class="flex items-center justify-between gap-3 py-2.5">
          <div class="min-w-0 flex-1">
            <p class="font-bold text-xs text-ink break-words">${safeTitle}${modeTagHtml}</p>
            <p class="text-xs text-muted tabular-nums">${unitLabel}</p>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <div class="flex items-center gap-1.5 bg-surface-warm border border-line rounded-xl p-1">
              <button type="button" data-modal-dec="${safeId}" aria-label="Quitar ${isKg ? '100 g de ' : 'uno de '}${safeTitle}"
                class="size-11 rounded-lg bg-white shadow-2xs font-bold text-xs flex items-center justify-center cursor-pointer active:scale-90">−</button>
              <span class="text-xs font-bold min-w-10 text-center tabular-nums">${qtyDisplay}</span>
              <button type="button" data-modal-inc="${safeId}" aria-label="Agregar ${isKg ? '100 g más de ' : 'uno más de '}${safeTitle}" ${atMax ? 'disabled class="size-11 rounded-lg bg-stone-200 text-muted font-bold text-xs flex items-center justify-center cursor-not-allowed"' : 'class="size-11 rounded-lg bg-white shadow-2xs font-bold text-xs flex items-center justify-center cursor-pointer active:scale-90"'}>+</button>
            </div>
            <p class="font-extrabold text-xs text-ink min-w-16 text-right tabular-nums">${formatPrice(subtotal)}</p>
          </div>
        </div>
      `;
    }).join('');

    if (focused) {
      const escapedId = CSS.escape(focused.id);
      const primary = modalList.querySelector(`[data-modal-${focused.action}="${escapedId}"]`);
      let target = primary && !primary.disabled ? primary : null;
      if (!target) {
        const siblingAction = focused.action === 'inc' ? 'dec' : 'inc';
        const sibling = modalList.querySelector(`[data-modal-${siblingAction}="${escapedId}"]`);
        target = sibling && !sibling.disabled ? sibling : (checkoutBtn || closeBtn);
      }
      target?.focus({ preventScroll: true });
    }
  }

  let prevTotalPrice = 0;

  function handleSnapshot(snapshot) {
    if (cartBadge) {
      cartBadge.textContent = `${snapshot.totalCount} ${snapshot.totalCount === 1 ? itemLabelSingular : itemLabelPlural}`;
    }
    if (cartTotal) {
      cartTotal.textContent = formatPrice(snapshot.totalPrice);
      if (
        snapshot.totalCount > 0 &&
        prevTotalPrice > 0 &&
        snapshot.totalPrice !== prevTotalPrice &&
        cartTotal.animate &&
        !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      ) {
        cartTotal.animate(
          [{ transform: 'scale(1.12)' }, { transform: 'scale(1)' }],
          { duration: 160, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }
        );
      }
    }
    prevTotalPrice = snapshot.totalPrice;

    if (cartBar) {
      if (snapshot.totalCount > 0) {
        cartBar.classList.remove('cart-bar-hidden');
        cartBar.classList.add('cart-bar-visible');
      } else {
        cartBar.classList.add('cart-bar-hidden');
        cartBar.classList.remove('cart-bar-visible');
        closeModal();
      }
    }

    renderModal(snapshot);
    if (typeof onCartChange === 'function') {
      onCartChange(snapshot);
    }
  }

  store.subscribe(handleSnapshot);

  if (cartBar) cartBar.addEventListener('click', openModal);
  if (closeBtn) closeBtn.addEventListener('click', closeModal);
  if (cartModal) {
    cartModal.addEventListener('click', (e) => {
      if (e.target === cartModal) closeModal();
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      if (notesInput) notesInput.value = '';
      store.clear();
      showToast('Pedido vaciado');
    });
  }

  if (nameInput) nameInput.addEventListener('input', () => clearFieldError(nameInput, nameError));
  if (addressInput) addressInput.addEventListener('input', () => clearFieldError(addressInput, addressError));

  if (checkoutBtn) {
    checkoutBtn.addEventListener('click', async () => {
      if (isSubmitting) return;

      const items = store.getItems();
      if (!items.length) {
        showToast('El pedido está vacío', true);
        return;
      }

      const name = nameInput?.value.trim() || '';
      const fulfillment = getSelectedFulfillment();
      const address = addressInput?.value.trim() || '';
      const payment = getSelectedPayment();
      const notes = notesInput?.value.trim() || '';

      let eventDateDisplay = '';
      let eventDateIso = null;
      if (mode === 'eventos') {
        const when = getSelectedEventWhen();
        if (when === 'hoy') {
          eventDateIso = getLocalIsoDate(0);
          eventDateDisplay = `Hoy (${eventDateIso})`;
        } else if (when === 'manana') {
          eventDateIso = getLocalIsoDate(1);
          eventDateDisplay = `Mañana (${eventDateIso})`;
        } else {
          const customDate = eventDateInput?.value.trim() || '';
          eventDateIso = customDate || null;
          eventDateDisplay = customDate;
        }
      }

      if (!name) {
        setStep(2);
        nameError?.classList.remove('hidden');
        nameInput?.setAttribute('aria-invalid', 'true');
        nameInput?.classList.add('border-red-600');
        nameInput?.focus();
        showToast(mode === 'eventos' ? 'Ingresá el salón u organizador' : 'Ingresá tu nombre y apellido', true);
        return;
      }

      if (mode === 'tienda' && fulfillment === 'envio' && !address) {
        setStep(2);
        addressError?.classList.remove('hidden');
        addressInput?.setAttribute('aria-invalid', 'true');
        addressInput?.classList.add('border-red-600');
        addressInput?.focus();
        showToast('Ingresá la dirección para el envío', true);
        return;
      }

      clearFieldError(nameInput, nameError);
      clearFieldError(addressInput, addressError);

      isSubmitting = true;
      const originalBtnHtml = checkoutBtn.innerHTML;
      checkoutBtn.disabled = true;
      checkoutBtn.textContent = 'Abriendo WhatsApp...';

      try {
        const customerData = { name, fulfillment, address, eventDate: eventDateDisplay, payment, notes };
        if (mode === 'tienda') {
          saveCustomerPrefs({ name, fulfillment, address, payment });
        } else {
          saveEventosPrefs({ name, address, payment });
        }

        const total = store.getTotalPrice();
        const canal = mode === 'eventos'
          ? 'eventos'
          : (options.canal || 'tienda');

        // Wait up to 1.2s for Supabase insert to complete before redirecting to WhatsApp
        try {
          await Promise.race([
            recordWhatsAppOrder({
              canal,
              cliente_nombre: name,
              modalidad_entrega: fulfillment,
              direccion: address,
              fecha_evento: eventDateIso,
              medio_pago: payment,
              notas: notes,
              items,
              total
            }),
            new Promise(resolve => setTimeout(resolve, 1200))
          ]);
        } catch (err) {
          console.warn('Order log failed:', err);
        }

        closeModal();
        if (notesInput) notesInput.value = '';
        store.archiveOrder(customerData);
        showToast('¡Pedido enviado! Podés repetirlo si necesitás volver.');

        checkoutViaWhatsApp(items, { mode, customerData });
      } finally {
        setTimeout(() => {
          isSubmitting = false;
          checkoutBtn.disabled = false;
          checkoutBtn.innerHTML = originalBtnHtml;
        }, 1500);
      }
    });
  }

  if (modalList) {
    modalList.addEventListener('click', (e) => {
      const repeatBtn = e.target.closest('#btn-modal-repeat-order');
      if (repeatBtn) {
        if (store.restoreLastOrder()) {
          showToast('Último pedido cargado');
        }
        return;
      }

      const decBtn = e.target.closest('[data-modal-dec]');
      if (decBtn) {
        store.decrement(decBtn.getAttribute('data-modal-dec'));
        return;
      }

      const incBtn = e.target.closest('[data-modal-inc]');
      if (incBtn) {
        const ok = store.increment(incBtn.getAttribute('data-modal-inc'));
        if (!ok) showToast('Alcanzaste el máximo disponible para este ítem', true);
      }
    });
  }

  handleSnapshot(store.getSnapshot());

  return {
    open: openModal,
    close: closeModal
  };
}
