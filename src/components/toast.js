const BASE_CLASSES =
  'toast-bar fixed top-[max(1rem,env(safe-area-inset-top))] right-4 left-4 sm:left-auto sm:max-w-xs z-50 text-white px-4 py-3 rounded-2xl shadow-xl text-xs font-semibold flex items-center gap-2';

/**
 * Ensures the toast container element exists in the DOM.
 * @returns {HTMLElement}
 */
function ensureToastElement() {
  let toast = document.getElementById('toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    toast.className = `${BASE_CLASSES} bg-ink toast-hidden`;
    toast.innerHTML = '<span id="toast-icon">✓</span><span id="toast-msg">Acción completada</span>';
    document.body.appendChild(toast);
  }
  return toast;
}

/**
 * Reusable accessible toast notification component.
 * Auto-mounts DOM elements if missing.
 * @param {string} msg - notification message
 * @param {boolean} [isError=false] - whether this is an error alert
 */
export function showToast(msg, isError = false) {
  const toast = ensureToastElement();
  const msgEl = document.getElementById('toast-msg');
  const iconEl = document.getElementById('toast-icon');

  if (msgEl) msgEl.textContent = msg;
  if (iconEl) iconEl.textContent = isError ? '⚠' : '✓';

  toast.className = `${BASE_CLASSES} ${isError ? 'bg-red-600' : 'bg-ink'} toast-visible`;

  if (toast._timer) clearTimeout(toast._timer);
  toast._timer = setTimeout(() => {
    toast.classList.remove('toast-visible');
    toast.classList.add('toast-hidden');
  }, 2500);
}
