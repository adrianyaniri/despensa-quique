import { sbClient } from '../supabase.js';

const STORAGE_KEY = 'quique_productos';

/**
 * Normalizes a raw product record (from Supabase, localStorage, or menu.json)
 * so channel flags and consignment pricing are always consistent.
 *
 * @param {object} p
 * @returns {object}
 */
export function normalizeProduct(p = {}) {
  const id = p.id || String(p.nombre || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  const visibleTienda = typeof p.visible_tienda === 'boolean' ? p.visible_tienda : true;
  const aptoConsignacion = typeof p.apto_consignacion === 'boolean'
    ? p.apto_consignacion
    : (p.mostrar_en_precios !== false);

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
    apto_consignacion: aptoConsignacion,
    mostrar_en_precios: p.mostrar_en_precios !== false,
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
    msg.includes('precio_consignacion')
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
 * Fetches products visible in the general storefront (/catalogo).
 * @returns {Promise<Array>}
 */
export async function fetchStoreProducts() {
  const all = await fetchProducts();
  return all.filter(p => p.visible_tienda !== false);
}

/**
 * Backwards-compatible alias for general store catalog products.
 */
export const fetchPublicProducts = fetchStoreProducts;

/**
 * Fetches products enabled for party halls / events (/eventos, consignment).
 * @returns {Promise<Array>}
 */
export async function fetchEventProducts() {
  const all = await fetchProducts();
  return all.filter(p => p.apto_consignacion === true);
}

/**
 * Saves (upserts) a product to Supabase.
 * Falls back gracefully if new channel columns haven't been migrated in Supabase yet.
 *
 * @param {object} product
 * @returns {Promise<{ success: boolean, error?: object, legacySchemaFallback?: boolean }>}
 */
export async function saveProduct(product) {
  const aptoConsignacion = typeof product.apto_consignacion === 'boolean'
    ? product.apto_consignacion
    : Boolean(product.mostrar_en_precios);
  const visibleTienda = typeof product.visible_tienda === 'boolean'
    ? product.visible_tienda
    : true;

  const payload = {
    ...product,
    visible_tienda: visibleTienda,
    apto_consignacion: aptoConsignacion,
    mostrar_en_precios: aptoConsignacion,
    precio_consignacion: product.precio_consignacion ? Number(product.precio_consignacion) : null
  };

  try {
    const { error } = await sbClient.from('productos').upsert(payload);
    if (!error) {
      return { success: true };
    }

    if (isMissingChannelColumnError(error)) {
      const {
        visible_tienda: _vt,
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
 * Toggles `apto_consignacion` (/eventos consignment portal visibility)
 * and keeps `mostrar_en_precios` in sync for backwards compatibility.
 *
 * @param {string} id
 * @param {boolean} apto_consignacion
 * @returns {Promise<{ success: boolean, error?: object, legacySchemaFallback?: boolean }>}
 */
export async function toggleProductConsignment(id, apto_consignacion) {
  try {
    const { error } = await sbClient
      .from('productos')
      .update({ apto_consignacion, mostrar_en_precios: apto_consignacion })
      .eq('id', id);
    if (!error) return { success: true };

    if (isMissingChannelColumnError(error)) {
      const { error: retryError } = await sbClient
        .from('productos')
        .update({ mostrar_en_precios: apto_consignacion })
        .eq('id', id);
      if (!retryError) {
        return { success: true, legacySchemaFallback: true };
      }
      return { success: false, error: retryError };
    }

    return { success: false, error };
  } catch (e) {
    return { success: false, error: e };
  }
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
