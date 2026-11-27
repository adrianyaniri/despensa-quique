import { sbClient } from '../supabase.js';

const STORAGE_KEY = 'quique_ofertas';
const VISIBILITY_FALLBACK_KEY = 'quique_ofertas_visibilidad';

export const VALID_OFFER_VISIBILITIES = ['ambas', 'ofertas', 'catalogo'];

/**
 * Normalizes an offer visibility value to one of the supported channels.
 * Defaults to 'ambas' for legacy or unrecognized values.
 * @param {string|null|undefined} value
 * @returns {'ambas'|'ofertas'|'catalogo'}
 */
export function normalizeOfferVisibility(value) {
  if (value === 'ofertas' || value === 'catalogo') return value;
  return 'ambas';
}

function readVisibilityFallback() {
  try {
    const raw = localStorage.getItem(VISIBILITY_FALLBACK_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeVisibilityFallback(id, visibilidad) {
  if (!id) return;
  try {
    const map = readVisibilityFallback();
    map[id] = normalizeOfferVisibility(visibilidad);
    localStorage.setItem(VISIBILITY_FALLBACK_KEY, JSON.stringify(map));
  } catch {}
}

function normalizeOffers(offers) {
  const fallbackMap = readVisibilityFallback();
  return (offers || []).map(o => ({
    ...o,
    visibilidad: normalizeOfferVisibility(o?.visibilidad ?? fallbackMap[o?.id])
  }));
}

/**
 * Checks whether an offer is active, not expired, and configured to appear on a given public page.
 * @param {object} offer
 * @param {'ofertas'|'catalogo'} surface
 * @param {Date} [now]
 * @returns {boolean}
 */
export function isOfferVisibleIn(offer, surface, now = new Date()) {
  if (!offer || offer.activo === false) return false;
  if (offer.vigencia_hasta && new Date(offer.vigencia_hasta) <= now) return false;
  const vis = normalizeOfferVisibility(offer.visibilidad);
  return vis === 'ambas' || vis === surface;
}

function readCachedOffers() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? normalizeOffers(parsed) : [];
  } catch {
    return [];
  }
}

/**
 * Fetches all offers from Supabase ordered by creation date.
 * If Supabase errors, falls back to local storage cache.
 * If table is empty, returns an empty array (no artificial mocks).
 *
 * @returns {Promise<Array>} array of offer objects
 */
export async function fetchOffers() {
  try {
    const { data, error } = await sbClient
      .from('ofertas')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      console.warn('Offers: error from Supabase, attempting local cache fallback:', error);
      return readCachedOffers();
    }

    const offers = normalizeOffers(data || []);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(offers));
    } catch {}
    return offers;
  } catch (err) {
    console.warn('Offers: network error, attempting local cache fallback:', err);
    return readCachedOffers();
  }
}

/**
 * Saves (upserts) an offer to Supabase and syncs local storage.
 * Falls back cleanly if the `visibilidad` column has not been migrated yet.
 * @param {object} offer
 * @returns {Promise<{ success: boolean, error?: object, missingVisibilityColumn?: boolean }>}
 */
export async function saveOffer(offer) {
  const normalizedVis = normalizeOfferVisibility(offer?.visibilidad);
  writeVisibilityFallback(offer?.id, normalizedVis);

  const payload = {
    ...offer,
    visibilidad: normalizedVis
  };

  try {
    const { error } = await sbClient.from('ofertas').upsert(payload);
    if (error) {
      const msg = String(error.message || '').toLowerCase();
      if (error.code === 'PGRST204' || error.code === '42703' || msg.includes('visibilidad')) {
        const { visibilidad: _ignored, ...restWithoutVisibilidad } = payload;
        const { error: retryError } = await sbClient.from('ofertas').upsert(restWithoutVisibilidad);
        if (retryError) {
          console.error('Offers: retry upsert error in Supabase:', retryError);
          return { success: false, error: retryError };
        }
        return { success: true, missingVisibilityColumn: true };
      }

      console.error('Offers: upsert error in Supabase:', error);
      return { success: false, error };
    }
    return { success: true };
  } catch (err) {
    console.error('Offers: exception during upsert:', err);
    return { success: false, error: err };
  }
}

/**
 * Toggles the `activo` status of an offer.
 * @param {string} id
 * @param {boolean} activo
 * @returns {Promise<{ success: boolean }>}
 */
export async function toggleOfferActive(id, activo) {
  try {
    const { error } = await sbClient
      .from('ofertas')
      .update({ activo })
      .eq('id', id);
    return { success: !error };
  } catch (err) {
    return { success: false };
  }
}

/**
 * Deletes an offer by ID.
 * @param {string} id
 * @returns {Promise<{ success: boolean }>}
 */
export async function deleteOffer(id) {
  try {
    const { error } = await sbClient
      .from('ofertas')
      .delete()
      .eq('id', id);
    return { success: !error };
  } catch (err) {
    return { success: false };
  }
}
