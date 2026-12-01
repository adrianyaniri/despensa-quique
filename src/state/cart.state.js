const PREFS_STORAGE_KEY = 'quique_customer_prefs_v1';

/**
 * Normalizes a catalog offer ID so /ofertas and /catalogo share the same cart key.
 * @param {string|number} id
 * @returns {string}
 */
export function getOfferCartId(id) {
  const raw = String(id || '');
  return raw.startsWith('oferta:') ? raw : `oferta:${raw}`;
}

/**
 * Formats a weight in grams into a concise Argentine grocery label.
 * @param {number} grams
 * @returns {string}
 */
export function formatGrams(grams) {
  const g = Math.max(0, Math.round(Number(grams) || 0));
  if (g >= 1000 && g % 1000 === 0) {
    return `${g / 1000} kg`;
  }
  return `${g} g`;
}

/**
 * Calculates the subtotal in ARS for either a unit ('c/u') or weight ('kg') cart item.
 * @param {object} item
 * @returns {number}
 */
export function getItemSubtotal(item) {
  if (!item) return 0;
  const price = Number(item.price || 0);
  if (item.unit === 'kg') {
    const grams = Math.max(0, Number(item.grams || 0));
    return Math.round((price * grams) / 1000);
  }
  return Math.round(Number(item.qty || 0) * price);
}

function resolveStorage(explicitStorage) {
  if (explicitStorage) return explicitStorage;
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {}
  return null;
}

export function getCustomerPrefs(explicitStorage) {
  const storage = resolveStorage(explicitStorage);
  if (!storage) return {};
  try {
    const raw = storage.getItem(PREFS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveCustomerPrefs(prefs, explicitStorage) {
  const storage = resolveStorage(explicitStorage);
  if (!storage || !prefs) return;
  try {
    const current = getCustomerPrefs(storage);
    storage.setItem(PREFS_STORAGE_KEY, JSON.stringify({ ...current, ...prefs }));
  } catch {}
}

/**
 * Persistent, DOM-independent cart state store.
 * Supports both unit ('c/u') and weight ('kg', tracked in grams) items,
 * channel isolation via `storageKey`, and archiving/repeating the last order.
 */
export class CartStore {
  constructor(options = {}) {
    this.storageKey = options.storageKey || 'quique_cart_tienda_v1';
    this.lastOrderKey = options.lastOrderKey || 'quique_last_order_tienda_v1';
    this.storage = resolveStorage(options.storage);
    this.items = {};
    this.listeners = new Set();

    this._hydrate();

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('storage', (e) => {
        if (e.key === this.storageKey) {
          this._hydrate();
          this.notify({ persist: false });
        }
      });
    }
  }

  _hydrate() {
    if (!this.storage) return;
    try {
      const raw = this.storage.getItem(this.storageKey);
      if (!raw) {
        this.items = {};
        return;
      }
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        this.items = parsed;
      }
    } catch {
      this.items = {};
    }
  }

  _persist() {
    if (!this.storage) return;
    try {
      if (Object.keys(this.items).length === 0) {
        this.storage.removeItem(this.storageKey);
      } else {
        this.storage.setItem(this.storageKey, JSON.stringify(this.items));
      }
    } catch {}
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  notify({ persist = true } = {}) {
    if (persist) this._persist();
    const snapshot = this.getSnapshot();
    this.listeners.forEach(fn => {
      try {
        fn(snapshot);
      } catch (err) {
        console.error('CartStore listener error:', err);
      }
    });
  }

  /**
   * Adds a unit ('c/u') item or delegates to weight addition if `item.unit === 'kg'`.
   * @param {object} item
   * @param {number} [qty=1]
   * @returns {boolean}
   */
  addItem(item, qty = 1) {
    if (!item || !item.id) return false;
    if (item.unit === 'kg') {
      return this.addWeightItem(item, item.grams || 200);
    }

    const existing = this.items[item.id];
    const currentQty = existing ? existing.qty : 0;
    const maxStock = item.maxStock || Infinity;

    if (currentQty + qty > maxStock) {
      return false;
    }

    if (existing) {
      existing.qty += qty;
    } else {
      this.items[item.id] = {
        id: item.id,
        title: item.title,
        price: Number(item.price || 0),
        regularPrice: item.regularPrice ? Number(item.regularPrice) : null,
        maxStock: item.maxStock || null,
        unit: 'c/u',
        qty,
        ...(item.salonMode ? { salonMode: item.salonMode } : {})
      };
    }

    this.notify();
    return true;
  }

  /**
   * Adds grams of a weight-based ('kg') product (minimum 100g).
   * @param {{ id: string, title: string, price: number }} item
   * @param {number} [grams=200]
   * @returns {boolean}
   */
  addWeightItem(item, grams = 200) {
    if (!item || !item.id) return false;
    const safeGrams = Math.max(100, Math.round(Number(grams) || 200));
    const existing = this.items[item.id];

    if (existing && existing.unit === 'kg') {
      existing.grams = (existing.grams || 0) + safeGrams;
      existing.price = Number(item.price || existing.price || 0);
    } else {
      this.items[item.id] = {
        id: item.id,
        title: item.title,
        price: Number(item.price || 0),
        regularPrice: null,
        maxStock: null,
        unit: 'kg',
        grams: safeGrams,
        qty: 1,
        ...(item.salonMode ? { salonMode: item.salonMode } : {})
      };
    }

    this.notify();
    return true;
  }

  increment(id) {
    const item = this.items[id];
    if (!item) return false;

    if (item.unit === 'kg') {
      item.grams = (item.grams || 100) + 100;
      this.notify();
      return true;
    }

    const maxStock = item.maxStock || Infinity;
    if (item.qty >= maxStock) {
      return false;
    }

    item.qty++;
    this.notify();
    return true;
  }

  decrement(id) {
    const item = this.items[id];
    if (!item) return;

    if (item.unit === 'kg') {
      item.grams = (item.grams || 0) - 100;
      if (item.grams < 100) {
        delete this.items[id];
      }
      this.notify();
      return;
    }

    item.qty--;
    if (item.qty <= 0) {
      delete this.items[id];
    }

    this.notify();
  }

  removeItem(id) {
    if (this.items[id]) {
      delete this.items[id];
      this.notify();
    }
  }

  clear() {
    this.items = {};
    this.notify();
  }

  /**
   * Archives the current cart & customer metadata as the last order before clearing,
   * allowing one-tap recovery or repeat orders.
   * @param {object|null} [customerData=null]
   */
  archiveOrder(customerData = null) {
    const items = this.getItems();
    if (items.length && this.storage) {
      try {
        this.storage.setItem(this.lastOrderKey, JSON.stringify({
          items,
          total: this.getTotalPrice(),
          customerData,
          savedAt: new Date().toISOString()
        }));
      } catch {}
    }
    this.clear();
  }

  getLastOrder() {
    if (!this.storage) return null;
    try {
      const raw = this.storage.getItem(this.lastOrderKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.items) || parsed.items.length === 0) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  restoreLastOrder() {
    const last = this.getLastOrder();
    if (!last) return false;
    const restored = {};
    for (const item of last.items) {
      if (item && item.id) {
        restored[item.id] = { ...item };
      }
    }
    if (Object.keys(restored).length === 0) return false;
    this.items = restored;
    this.notify();
    return true;
  }

  getItems() {
    return Object.values(this.items);
  }

  getItem(id) {
    return this.items[id] || null;
  }

  getQuantity(id) {
    const item = this.items[id];
    if (!item) return 0;
    return item.unit === 'kg' ? (item.grams || 0) : item.qty;
  }

  getTotalCount() {
    return Object.values(this.items).reduce((sum, item) => {
      return sum + (item.unit === 'kg' ? 1 : item.qty);
    }, 0);
  }

  getTotalPrice() {
    return Object.values(this.items).reduce((sum, item) => sum + getItemSubtotal(item), 0);
  }

  getTotalSavings() {
    return Object.values(this.items).reduce((sum, item) => {
      if (item.unit === 'kg') return sum;
      const regular = item.regularPrice || item.price;
      return sum + item.qty * Math.max(0, regular - item.price);
    }, 0);
  }

  getSnapshot() {
    const totalCount = this.getTotalCount();
    return {
      items: this.getItems(),
      totalCount,
      totalPrice: this.getTotalPrice(),
      totalSavings: this.getTotalSavings(),
      isEmpty: totalCount === 0
    };
  }
}

export const cartStore = new CartStore({
  storageKey: 'quique_cart_tienda_v1',
  lastOrderKey: 'quique_last_order_tienda_v1'
});

export const eventosCartStore = new CartStore({
  storageKey: 'quique_cart_eventos_v1',
  lastOrderKey: 'quique_last_order_eventos_v1'
});
