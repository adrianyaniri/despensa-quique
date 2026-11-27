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
    bar.className = 'cart-bar cart-bar-hidden fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-4 right-4 z-40 max-w-xl mx-auto bg-stone-900 text-white rounded-2xl p-3 sm:p-3.5 shadow-2xl flex items-center justify-between cursor-pointer border border-stone-800';
    bar.innerHTML = `
      <div class="flex items-center gap-2.5 min-w-0">
        <span class="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center text-base shrink-0" aria-hidden="true">🛒</span>
        <div class="min-w-0">
          <p id="cart-badge" class="text-xs font-bold leading-tight truncate">0 productos</p>
          <span id="cart-total" class="font-black text-sm text-emerald-400 tabular-nums">$0</span>
        </div>
      </div>
      <div class="flex items-center gap-2 shrink-0">
        <button type="button" class="rounded-xl bg-wa hover:bg-wa-hover active:scale-95 text-white min-h-11 px-3.5 sm:px-4 text-xs font-black shadow-md flex items-center gap-1.5 cursor-pointer transition-all">
          <span>Revisar pedido</span>
          <span class="text-sm font-bold">&rarr;</span>
        </button>
      </div>
    `;
    document.body.appendChild(bar);
  }

  if (!document.getElementById('cart-modal')) {
    const modal = document.createElement('dialog');
    modal.id = 'cart-modal';
    modal.className = 'rounded-3xl border border-line p-0 backdrop:bg-ink/40 shadow-2xl max-w-md w-[92vw] mx-auto';

    const formFieldsHtml = isEventos ? `
      <div>
        <label for="checkout-name" class="block text-xs font-bold text-stone-600 mb-1">Salón / Organizador <span class="text-muted font-normal">(obligatorio)</span></label>
        <input type="text" id="checkout-name" required maxlength="80" autocomplete="organization" aria-describedby="checkout-name-error" class="w-full rounded-xl border border-line min-h-11 px-3 py-2.5 text-base sm:text-sm" placeholder="Ej: Salón Los Pinos / Laura">
        <p id="checkout-name-error" class="hidden text-xs font-semibold text-red-700 mt-1" role="alert">Ingresá el nombre del salón u organizador.</p>
      </div>
      <div>
        <label for="checkout-event-date" class="block text-xs font-bold text-stone-600 mb-1">Fecha del evento <span class="text-muted font-normal">(obligatorio)</span></label>
        <input type="date" id="checkout-event-date" required aria-describedby="checkout-date-error" class="w-full rounded-xl border border-line min-h-11 px-3 py-2.5 text-base sm:text-sm bg-white">
        <p id="checkout-date-error" class="hidden text-xs font-semibold text-red-700 mt-1" role="alert">Indicá la fecha aproximada del evento.</p>
      </div>
      <div>
        <label for="checkout-address" class="block text-xs font-bold text-stone-600 mb-1">Dirección del salón / entrega <span class="text-muted font-normal">(opcional)</span></label>
        <input type="text" id="checkout-address" maxlength="120" class="w-full rounded-xl border border-line min-h-11 px-3 py-2.5 text-base sm:text-sm" placeholder="Calle, altura y localidad">
      </div>
      <div>
        <label for="checkout-payment" class="block text-xs font-bold text-stone-600 mb-1">Medio de Pago</label>
        <select id="checkout-payment" class="w-full rounded-xl border border-line min-h-11 px-3 py-2.5 text-base sm:text-sm bg-white">
          <option value="transferencia">Transferencia / Seña / Alias</option>
          <option value="efectivo">Efectivo</option>
        </select>
      </div>
      <div>
        <label for="checkout-notes" class="block text-xs font-bold text-stone-600 mb-1">Notas del evento <span class="text-muted font-normal">(opcional)</span></label>
        <textarea id="checkout-notes" rows="2" maxlength="200" class="w-full rounded-xl border border-line px-3 py-2 text-base sm:text-sm resize-none" placeholder="Horario de entrega, cantidad de invitados, aclaraciones..."></textarea>
      </div>
    ` : `
      <div>
        <label for="checkout-name" class="block text-xs font-bold text-stone-600 mb-1">Nombre y Apellido <span class="text-muted font-normal">(obligatorio)</span></label>
        <input type="text" id="checkout-name" required maxlength="80" autocomplete="name" aria-describedby="checkout-name-error" class="w-full rounded-xl border border-line min-h-11 px-3 py-2.5 text-base sm:text-sm" placeholder="Ej: Juan Pérez">
        <p id="checkout-name-error" class="hidden text-xs font-semibold text-red-700 mt-1" role="alert">Ingresá tu nombre y apellido para enviar el pedido.</p>
      </div>
      <div>
        <span class="block text-xs font-bold text-stone-600 mb-1.5">Modalidad de Entrega</span>
        <div class="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Modalidad de entrega">
          <label class="flex items-center justify-center gap-1.5 rounded-xl border border-line bg-stone-50 has-[:checked]:bg-espresso has-[:checked]:text-white has-[:checked]:border-espresso min-h-11 px-3 text-xs font-bold cursor-pointer transition-all">
            <input type="radio" name="checkout-fulfillment" value="retiro" checked class="sr-only">
            <span aria-hidden="true">🏪</span>
            <span>Retiro en local</span>
          </label>
          <label class="flex items-center justify-center gap-1.5 rounded-xl border border-line bg-stone-50 has-[:checked]:bg-espresso has-[:checked]:text-white has-[:checked]:border-espresso min-h-11 px-3 text-xs font-bold cursor-pointer transition-all">
            <input type="radio" name="checkout-fulfillment" value="envio" class="sr-only">
            <span aria-hidden="true">🛵</span>
            <span>Envío a domicilio</span>
          </label>
        </div>
      </div>
      <div id="checkout-address-wrap" class="hidden">
        <label for="checkout-address" class="block text-xs font-bold text-stone-600 mb-1">Dirección de entrega <span class="text-muted font-normal">(obligatorio para envío)</span></label>
        <input type="text" id="checkout-address" maxlength="120" autocomplete="street-address" aria-describedby="checkout-address-error" class="w-full rounded-xl border border-line min-h-11 px-3 py-2.5 text-base sm:text-sm" placeholder="Ej: Gibraltar 1051, entre...">
        <p id="checkout-address-error" class="hidden text-xs font-semibold text-red-700 mt-1" role="alert">Indicá la dirección para el envío.</p>
      </div>
      <div>
        <label for="checkout-payment" class="block text-xs font-bold text-stone-600 mb-1">Medio de Pago</label>
        <select id="checkout-payment" class="w-full rounded-xl border border-line min-h-11 px-3 py-2.5 text-base sm:text-sm bg-white">
          <option value="efectivo">Efectivo</option>
          <option value="transferencia">Transferencia / MercadoPago / Alias</option>
        </select>
      </div>
      <div>
        <label for="checkout-notes" class="block text-xs font-bold text-stone-600 mb-1">Aclaraciones / notas <span class="text-muted font-normal">(opcional)</span></label>
        <textarea id="checkout-notes" rows="2" maxlength="200" class="w-full rounded-xl border border-line px-3 py-2 text-base sm:text-sm resize-none" placeholder="Ej: Fetas finas, horario aproximado, timbre..."></textarea>
      </div>
    `;

    modal.innerHTML = `
      <div class="p-5 sm:p-6 max-h-[90dvh] overflow-y-auto no-scrollbar">
        <div class="flex items-center justify-between pb-3 border-b border-line mb-3">
          <div>
            <h3 class="font-extrabold text-base text-ink">${safeTitle}</h3>
            <p class="text-xs text-muted">${safeSubtitle}</p>
          </div>
          <button id="close-cart-btn" type="button" aria-label="Cerrar pedido" class="text-muted hover:text-ink text-lg leading-none font-bold size-11 -mr-2 inline-flex items-center justify-center rounded-xl cursor-pointer">✕</button>
        </div>

        <div id="cart-modal-items" class="max-h-[45vh] overflow-y-auto no-scrollbar space-y-1 py-1"></div>

        <div id="cart-modal-footer-section">
          <div class="pt-3 mt-3 border-t border-line space-y-1">
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold text-stone-600">Total estimado:</span>
              <span id="cart-modal-total" class="font-black text-lg text-ink tabular-nums">$0</span>
            </div>
          </div>

          <div class="pt-4 space-y-3">
            ${formFieldsHtml}
          </div>

          <div class="mt-4 space-y-2.5">
            <button id="checkout-btn" type="button"
              class="w-full rounded-2xl bg-wa hover:bg-wa-hover active:scale-95 text-white py-3.5 text-xs font-extrabold flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer">
              <span class="text-base" aria-hidden="true">✆</span>
              <span>Enviar pedido por WhatsApp</span>
            </button>

            <div class="flex items-center justify-between pt-1">
              <button id="clear-cart-btn" type="button" class="inline-flex items-center min-h-11 text-xs text-muted hover:text-rose-600 font-semibold underline cursor-pointer">
                Vaciar pedido
              </button>
              <span class="text-[10px] text-muted">Se abrirá WhatsApp con tu pedido listo para enviar</span>
            </div>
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
  const eventDateInput = document.getElementById('checkout-event-date');
  const eventDateError = document.getElementById('checkout-date-error');
  const paymentSelect = document.getElementById('checkout-payment');
  const notesInput = document.getElementById('checkout-notes');
  let isSubmitting = false;

  if (mode === 'tienda') {
    const prefs = getCustomerPrefs();
    if (nameInput && prefs.name && !nameInput.value) nameInput.value = prefs.name;
    if (addressInput && prefs.address && !addressInput.value) addressInput.value = prefs.address;
    if (paymentSelect && prefs.payment) paymentSelect.value = prefs.payment;
    if (prefs.fulfillment === 'envio') {
      const envioRadio = document.querySelector('input[name="checkout-fulfillment"][value="envio"]');
      if (envioRadio) envioRadio.checked = true;
    }
  }

  function getSelectedFulfillment() {
    if (mode === 'eventos') return 'consignacion';
    const checked = document.querySelector('input[name="checkout-fulfillment"]:checked');
    return checked?.value === 'envio' ? 'envio' : 'retiro';
  }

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
      const lastOrder = store.getLastOrder();
      modalList.innerHTML = `
        <div class="text-center py-6 space-y-3">
          <p class="text-xs text-muted">Tu pedido de ${escapeHtml(itemLabelPlural)} está vacío.</p>
          ${lastOrder ? `
            <button type="button" id="btn-modal-repeat-order"
              class="inline-flex items-center justify-center gap-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 border border-line text-espresso min-h-11 px-4 text-xs font-bold transition-all cursor-pointer">
              <span aria-hidden="true">🔄</span>
              <span>Repetir último pedido (${formatPrice(lastOrder.total)})</span>
            </button>
          ` : ''}
        </div>
      `;
      if (modalTotal) modalTotal.textContent = '$0';
      if (footerSection) footerSection.classList.add('hidden');
      return;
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

      return `
        <div class="flex items-center justify-between gap-3 py-2.5 border-b border-line last:border-0">
          <div class="min-w-0 flex-1">
            <p class="font-bold text-xs text-ink break-words">${safeTitle}</p>
            <p class="text-[11px] text-muted tabular-nums">${unitLabel}</p>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <div class="flex items-center gap-2 bg-stone-100 rounded-lg p-1">
              <button type="button" data-modal-dec="${safeId}" aria-label="Quitar ${isKg ? '100 g de ' : 'uno de '}${safeTitle}"
                class="size-10 rounded-lg bg-white shadow-2xs font-bold text-xs flex items-center justify-center cursor-pointer active:scale-90">−</button>
              <span class="text-xs font-bold min-w-10 text-center tabular-nums">${qtyDisplay}</span>
              <button type="button" data-modal-inc="${safeId}" aria-label="Agregar ${isKg ? '100 g más de ' : 'uno más de '}${safeTitle}" ${atMax ? 'disabled class="size-10 rounded-lg bg-stone-200 text-muted font-bold text-xs flex items-center justify-center cursor-not-allowed"' : 'class="size-10 rounded-lg bg-white shadow-2xs font-bold text-xs flex items-center justify-center cursor-pointer active:scale-90"'}>+</button>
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
  if (eventDateInput) eventDateInput.addEventListener('input', () => clearFieldError(eventDateInput, eventDateError));

  if (checkoutBtn) {
    checkoutBtn.addEventListener('click', () => {
      if (isSubmitting) return;

      const items = store.getItems();
      if (!items.length) {
        showToast('El pedido está vacío', true);
        return;
      }

      const name = nameInput?.value.trim() || '';
      const fulfillment = getSelectedFulfillment();
      const address = addressInput?.value.trim() || '';
      const eventDate = eventDateInput?.value.trim() || '';
      const payment = paymentSelect?.value || 'efectivo';
      const notes = notesInput?.value.trim() || '';

      if (!name) {
        nameError?.classList.remove('hidden');
        nameInput?.setAttribute('aria-invalid', 'true');
        nameInput?.classList.add('border-red-600');
        nameInput?.focus();
        showToast(mode === 'eventos' ? 'Ingresá el salón u organizador' : 'Ingresá tu nombre y apellido', true);
        return;
      }

      if (mode === 'tienda' && fulfillment === 'envio' && !address) {
        addressError?.classList.remove('hidden');
        addressInput?.setAttribute('aria-invalid', 'true');
        addressInput?.classList.add('border-red-600');
        addressInput?.focus();
        showToast('Ingresá la dirección para el envío', true);
        return;
      }

      if (mode === 'eventos' && !eventDate) {
        eventDateError?.classList.remove('hidden');
        eventDateInput?.setAttribute('aria-invalid', 'true');
        eventDateInput?.classList.add('border-red-600');
        eventDateInput?.focus();
        showToast('Indicá la fecha del evento', true);
        return;
      }

      clearFieldError(nameInput, nameError);
      clearFieldError(addressInput, addressError);
      clearFieldError(eventDateInput, eventDateError);

      isSubmitting = true;
      setTimeout(() => {
        isSubmitting = false;
      }, 800);

      const customerData = { name, fulfillment, address, eventDate, payment, notes };
      if (mode === 'tienda') {
        saveCustomerPrefs({ name, fulfillment, address, payment });
      }

      const total = store.getTotalPrice();
      const canal = mode === 'eventos'
        ? 'eventos'
        : (options.canal || 'tienda');

      // Synchronous WhatsApp open inside click gesture to avoid mobile popup blockers
      checkoutViaWhatsApp(items, { mode, customerData });

      // Fire-and-forget order log in Supabase
      recordWhatsAppOrder({
        canal,
        cliente_nombre: name,
        modalidad_entrega: fulfillment,
        direccion: address,
        fecha_evento: eventDate || null,
        medio_pago: payment,
        notas,
        items,
        total
      });

      closeModal();
      if (notesInput) notesInput.value = '';
      store.archiveOrder(customerData);
      showToast('¡Pedido enviado! Podés repetirlo si necesitás volver.');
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
