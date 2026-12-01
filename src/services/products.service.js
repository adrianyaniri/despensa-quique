import { sbClient } from '../supabase.js';

const STORAGE_KEY = 'quique_productos';
const SALON_MODE_FALLBACK_KEY = 'quique_productos_salon_modalidad';

export const VALID_SALON_MODES = ['none', 'consignacion', 'directa'];

export function isPicadaCategory(categoria) {
  return String(categoria || '').toLowerCase().includes('picada');
}

export function isBeverageCategory(categoria) {
  const cat = String(categoria || '').toLowerCase();
  return /bebida|cerveza|vino|gaseosa|agua|trago|espumante|fernet|aperitivo|jugo/.test(cat);
}

/**
 * Resolves the salon modality ('none' | 'consignacion' | 'directa') from explicit mode
 * or legacy `apto_consignacion` + category defaults.
 *
 * @param {string|null|undefined} rawMode
 * @param {boolean} aptoConsignacion
 * @param {string} [categoria]
 * @returns {'none'|'consignacion'|'directa'}
 */
export function normalizeSalonMode(rawMode, aptoConsignacion = false, categoria = '') {
  if (rawMode === 'none' || rawMode === 'consignacion' || rawMode === 'directa') {
    return rawMode;
  }
  if (aptoConsignacion) {
    return isPicadaCategory(categoria) ? 'directa' : 'consignacion';
  }
  return 'none';
}

function readSalonModeFallback() {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(SALON_MODE_FALLBACK_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeSalonModeFallback(id, mode) {
  if (!id) return;
  try {
    if (typeof localStorage === 'undefined') return;
    const map = readSalonModeFallback();
    if (mode == null) {
      delete map[id];
    } else {
      map[id] = mode;
    }
    localStorage.setItem(SALON_MODE_FALLBACK_KEY, JSON.stringify(map));
  } catch {}
}

/**
 * Normalizes a raw product record (from Supabase, localStorage, or menu.json)
 * so channel flags, salon modality, and consignment pricing are always consistent.
 *
 * @param {object} p
 * @returns {object}
 */
export function normalizeProduct(p = {}) {
  const id = p.id || String(p.nombre || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  const visibleTienda = typeof p.visible_tienda === 'boolean' ? p.visible_tienda : true;
  const rawAptoConsignacion = typeof p.apto_consignacion === 'boolean'
    ? p.apto_consignacion
    : (p.mostrar_en_precios !== false);

  const fallbackMap = readSalonModeFallback();
  const fallbackMode = (rawAptoConsignacion || fallbackMap[id] === 'none') ? fallbackMap[id] : undefined;
  const salonModalidad = normalizeSalonMode(p.salon_modalidad ?? fallbackMode, rawAptoConsignacion, p.categoria);
  const aptoConsignacion = salonModalidad !== 'none';

  const rawEventPrice = p.precio_consignacion;
  const parsedEventPrice = (rawEventPrice !== null && rawEventPrice !== undefined && rawEventPrice !== '')
    ? Number(rawEventPrice)
    : null;
  const precioConsignacion = Number.isFinite(parsedEventPrice) && parsedEventPrice > 0
    ? parsedEventPrice
    : null;

  return {
    ...p,
    id,
    descripcion: p.descripcion || '',
    precio: Number(p.precio || 0),
    unidad: p.unidad === 'kg' ? 'kg' : 'c/u',
    disponible: p.disponible !== false,
    visible_tienda: visibleTienda,
    salon_modalidad: salonModalidad,
    apto_consignacion: aptoConsignacion,
    mostrar_en_precios: aptoConsignacion,
    precio_consignacion: precioConsignacion
  };
}

/**
 * Resolves the effective unit/kg price for the /eventos consignment portal.
 * Uses `precio_consignacion` when configured (> 0), otherwise falls back to retail `precio`.
 *
 * @param {object} product
 * @returns {number}
 */
export function getEventProductPrice(product) {
  if (!product) return 0;
  const special = Number(product.precio_consignacion);
  if (Number.isFinite(special) && special > 0) {
    return special;
  }
  return Number(product.precio || 0);
}

function isMissingChannelColumnError(error) {
  if (!error) return false;
  const msg = String(error.message || '').toLowerCase();
  return (
    error.code === 'PGRST204' ||
    error.code === '42703' ||
    msg.includes('visible_tienda') ||
    msg.includes('apto_consignacion') ||
    msg.includes('precio_consignacion') ||
    msg.includes('salon_modalidad')
  );
}

/**
 * Fetches all products from Supabase ordered by creation date.
 * Falls back to localStorage cache and static /menu.json.
 *
 * @returns {Promise<Array>} array of normalized product objects
 */
export async function fetchProducts() {
  try {
    const { data, error } = await sbClient
      .from('productos')
      .select('*')
      .order('created_at', { ascending: true });

    if (!error && data && data.length > 0) {
      const normalized = data.map(normalizeProduct);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
      } catch {}
      return normalized;
    }

    console.warn('Products: Supabase returned empty or error, trying fallback:', error);
  } catch (err) {
    console.warn('Products: network error, trying fallback:', err);
  }

  // Fallback 1: cached localStorage
  try {
    const cached = localStorage.getItem(STORAGE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed)) return parsed.map(normalizeProduct);
    }
  } catch {}

  // Fallback 2: static menu.json
  try {
    const res = await fetch('/menu.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const fallback = await res.json();
    const items = Array.isArray(fallback) ? fallback : (fallback.productos || []);
    return items.map(normalizeProduct);
  } catch (e) {
    console.error('Products: all data sources failed:', e);
    return [];
  }
}

/**
 * Fetches in-stock products visible in the general storefront (/catalogo).
 * Out-of-stock items (`disponible === false`) are never shown publicly.
 * @returns {Promise<Array>}
 */
export async function fetchStoreProducts() {
  const all = await fetchProducts();
  return all.filter(p => p.visible_tienda !== false && p.disponible !== false);
}

/**
 * Backwards-compatible alias for general store catalog products.
 */
export const fetchPublicProducts = fetchStoreProducts;

/**
 * Fetches in-stock products enabled for party halls / events (/eventos).
 * @returns {Promise<Array>}
 */
export async function fetchEventProducts() {
  const all = await fetchProducts();
  return all.filter(p => p.salon_modalidad !== 'none' && p.disponible !== false);
}

/**
 * Saves (upserts) a product to Supabase.
 * Falls back gracefully if new channel columns haven't been migrated in Supabase yet.
 *
 * @param {object} product
 * @returns {Promise<{ success: boolean, error?: object, legacySchemaFallback?: boolean }>}
 */
export async function saveProduct(product) {
  const rawApto = typeof product.apto_consignacion === 'boolean'
    ? product.apto_consignacion
    : Boolean(product.mostrar_en_precios);
  const salonModalidad = normalizeSalonMode(product.salon_modalidad, rawApto, product.categoria);
  const aptoConsignacion = salonModalidad !== 'none';
  const visibleTienda = typeof product.visible_tienda === 'boolean'
    ? product.visible_tienda
    : true;

  const payload = {
    ...product,
    visible_tienda: visibleTienda,
    salon_modalidad: salonModalidad,
    apto_consignacion: aptoConsignacion,
    mostrar_en_precios: aptoConsignacion,
    precio_consignacion: product.precio_consignacion ? Number(product.precio_consignacion) : null
  };

  try {
    const { error } = await sbClient.from('productos').upsert(payload);
    if (!error) {
      writeSalonModeFallback(payload.id, null);
      return { success: true };
    }

    if (isMissingChannelColumnError(error)) {
      writeSalonModeFallback(payload.id, salonModalidad);
      const msg = String(error.message || '').toLowerCase();
      if (msg.includes('salon_modalidad') && !msg.includes('visible_tienda') && !msg.includes('apto_consignacion')) {
        const { salon_modalidad: _sm, ...withoutSalonMode } = payload;
        const { error: retrySalonErr } = await sbClient.from('productos').upsert(withoutSalonMode);
        if (!retrySalonErr) {
          return { success: true, legacySchemaFallback: true };
        }
      }

      const {
        visible_tienda: _vt,
        salon_modalidad: _sm,
        apto_consignacion: _ac,
        precio_consignacion: _pc,
        ...legacyPayload
      } = payload;
      const { error: retryError } = await sbClient.from('productos').upsert(legacyPayload);
      if (!retryError) {
        return { success: true, legacySchemaFallback: true };
      }
      console.error('Products: legacy upsert error:', retryError);
      return { success: false, error: retryError };
    }

    console.error('Products: upsert error:', error);
    return { success: false, error };
  } catch (e) {
    console.error('Products: upsert exception:', e);
    return { success: false, error: e };
  }
}

/**
 * Toggles the `disponible` (stock) field of a product.
 * @param {string} id
 * @param {boolean} disponible
 * @returns {Promise<{ success: boolean }>}
 */
export async function toggleProductAvailability(id, disponible) {
  try {
    const { error } = await sbClient
      .from('productos')
      .update({ disponible })
      .eq('id', id);
    return { success: !error };
  } catch (e) {
    return { success: false };
  }
}

/**
 * Toggles `visible_tienda` (/catalogo general store visibility).
 * @param {string} id
 * @param {boolean} visible_tienda
 * @returns {Promise<{ success: boolean, error?: object, legacySchemaFallback?: boolean }>}
 */
export async function toggleProductStoreVisibility(id, visible_tienda) {
  try {
    const { error } = await sbClient
      .from('productos')
      .update({ visible_tienda })
      .eq('id', id);
    if (!error) return { success: true };
    if (isMissingChannelColumnError(error)) {
      return { success: false, error, legacySchemaFallback: true };
    }
    return { success: false, error };
  } catch (e) {
    return { success: false, error: e };
  }
}

/**
 * Updates `salon_modalidad` ('none' | 'consignacion' | 'directa') for /eventos
 * and keeps `apto_consignacion` / `mostrar_en_precios` in sync.
 *
 * @param {string} id
 * @param {'none'|'consignacion'|'directa'} salon_modalidad
 * @returns {Promise<{ success: boolean, error?: object, legacySchemaFallback?: boolean }>}
 */
export async function updateProductSalonMode(id, salon_modalidad) {
  const mode = normalizeSalonMode(salon_modalidad, false);
  const apto_consignacion = mode !== 'none';

  try {
    const { error } = await sbClient
      .from('productos')
      .update({ salon_modalidad: mode, apto_consignacion, mostrar_en_precios: apto_consignacion })
      .eq('id', id);
    if (!error) {
      writeSalonModeFallback(id, null);
      return { success: true };
    }

    if (isMissingChannelColumnError(error)) {
      writeSalonModeFallback(id, mode);
      const { error: retryAptoError } = await sbClient
        .from('productos')
        .update({ apto_consignacion, mostrar_en_precios: apto_consignacion })
        .eq('id', id);
      if (!retryAptoError) {
        return { success: true, legacySchemaFallback: true };
      }

      const { error: retryLegacyError } = await sbClient
        .from('productos')
        .update({ mostrar_en_precios: apto_consignacion })
        .eq('id', id);
      if (!retryLegacyError) {
        return { success: true, legacySchemaFallback: true };
      }
      return { success: false, error: retryLegacyError };
    }

    return { success: false, error };
  } catch (e) {
    return { success: false, error: e };
  }
}

/**
 * Toggles `apto_consignacion` (/eventos consignment portal visibility)
 * and keeps `mostrar_en_precios` in sync for backwards compatibility.
 *
 * @param {string} id
 * @param {boolean} apto_consignacion
 * @returns {Promise<{ success: boolean, error?: object, legacySchemaFallback?: boolean }>}
 */
export async function toggleProductConsignment(id, apto_consignacion) {
  return updateProductSalonMode(id, apto_consignacion ? 'consignacion' : 'none');
}

export const toggleProductCatalogVisibility = toggleProductStoreVisibility;

/**
 * Deletes a product by ID.
 * @param {string} id
 * @returns {Promise<{ success: boolean }>}
 */
export async function deleteProduct(id) {
  try {
    const { error } = await sbClient.from('productos').delete().eq('id', id);
    return { success: !error };
  } catch (e) {
    return { success: false };
  }
}
