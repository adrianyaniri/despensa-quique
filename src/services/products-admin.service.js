import { sbClient } from '../supabase.js';

const STORAGE_KEY = 'quique_productos_admin_v1';

function readCachedMap() {
  try {
    if (typeof globalThis === 'undefined' || !globalThis.localStorage) return {};
    const raw = globalThis.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeCachedMap(map) {
  try {
    if (typeof globalThis === 'undefined' || !globalThis.localStorage) return;
    globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {}
}

/**
 * Fetches private admin metadata (cost, supplier, supplier consignment flag) per product.
 * Falls back silently to localStorage if `productos_admin` isn't migrated yet.
 *
 * @returns {Promise<Record<string, { costo: number|null, proveedor: string, es_consignacion_proveedor: boolean }>>}
 */
export async function fetchProductsAdminMeta() {
  const cached = readCachedMap();
  try {
    const { data, error } = await sbClient
      .from('productos_admin')
      .select('*');

    if (!error && Array.isArray(data)) {
      const merged = { ...cached };
      for (const row of data) {
        if (!row?.producto_id) continue;
        merged[row.producto_id] = {
          costo: row.costo !== null && row.costo !== undefined ? Number(row.costo) : null,
          proveedor: row.proveedor || '',
          es_consignacion_proveedor: Boolean(row.es_consignacion_proveedor)
        };
      }
      writeCachedMap(merged);
      return merged;
    }
  } catch (err) {
    console.warn('ProductsAdmin: error fetching meta, using local cache:', err);
  }
  return cached;
}

/**
 * Saves private cost & supplier metadata for a product.
 * @param {string} productoId
 * @param {{ costo?: number|null, proveedor?: string, es_consignacion_proveedor?: boolean }} meta
 * @returns {Promise<{ success: boolean }>}
 */
export async function saveProductAdminMeta(productoId, meta = {}) {
  if (!productoId) return { success: false };

  const cleanMeta = {
    costo: meta.costo !== null && meta.costo !== undefined && meta.costo !== '' && Number(meta.costo) > 0
      ? Number(meta.costo)
      : null,
    proveedor: String(meta.proveedor || '').trim(),
    es_consignacion_proveedor: Boolean(meta.es_consignacion_proveedor)
  };

  const map = readCachedMap();
  map[productoId] = cleanMeta;
  writeCachedMap(map);

  try {
    const { error } = await sbClient
      .from('productos_admin')
      .upsert({
        producto_id: productoId,
        ...cleanMeta,
        updated_at: new Date().toISOString()
      });
    return { success: !error };
  } catch {
    return { success: false };
  }
}
