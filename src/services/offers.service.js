import { sbClient } from '../supabase.js';

const STORAGE_KEY = 'quique_ofertas';
const VISIBILITY_FALLBACK_KEY = 'quique_ofertas_visibilidad';

export const OFFER_CHANNELS = ['ofertas', 'catalogo', 'eventos'];
export const VALID_OFFER_VISIBILITIES = [
  'ambas',
  'todas',
  'ofertas',
  'catalogo',
  'eventos',
  'ofertas,catalogo',
  'ofertas,eventos',
  'catalogo,eventos',
  'ofertas,catalogo,eventos'
];

/**
 * Parses an offer visibility value (legacy string, comma-separated list, or array)
 * into a deduplicated, canonically ordered array of channels.
 *
 * @param {string|string[]|null|undefined} value
 * @returns {Array<'ofertas'|'catalogo'|'eventos'>}
 */
export function parseOfferChannels(value) {
  if (Array.isArray(value)) {
    const picked = new Set(
      value.map(v => String(v || '').trim().toLowerCase()).filter(v => OFFER_CHANNELS.includes(v))
    );
    const ordered = OFFER_CHANNELS.filter(c => picked.has(c));
    return ordered.length ? ordered : ['ofertas', 'catalogo'];
  }

  const raw = String(value || '').trim().toLowerCase();
  if (!raw || raw === 'ambas') return ['ofertas', 'catalogo'];
  if (raw === 'todas') return ['ofertas', 'catalogo', 'eventos'];

  const tokens = raw.split(',').map(t => t.trim()).filter(Boolean);
  const picked = new Set();
  for (const token of tokens) {
    if (token === 'ambas') {
      picked.add('ofertas');
      picked.add('catalogo');
    } else if (token === 'todas') {
      OFFER_CHANNELS.forEach(c => picked.add(c));
    } else if (OFFER_CHANNELS.includes(token)) {
      picked.add(token);
    }
  }

  const ordered = OFFER_CHANNELS.filter(c => picked.has(c));
  return ordered.length ? ordered : ['ofertas', 'catalogo'];
}

/**
 * Serializes a list (or string) of channels into its canonical DB visibility string.
 * Preserves legacy `'ambas'` for `['ofertas', 'catalogo']` and `'todas'` for all 3 channels.
 *
 * @param {string|string[]|null|undefined} channels
 * @returns {string}
 */
export function serializeOfferChannels(channels) {
  const ordered = parseOfferChannels(channels);
  if (ordered.length === 2 && ordered[0] === 'ofertas' && ordered[1] === 'catalogo') {
    return 'ambas';
  }
  if (ordered.length === 3) {
    return 'todas';
  }
  return ordered.join(',');
}

/**
 * Normalizes an offer visibility value to its canonical string representation.
 * Defaults to 'ambas' (ofertas + catalogo) for legacy or unrecognized values.
 * @param {string|string[]|null|undefined} value
 * @returns {string}
 */
export function normalizeOfferVisibility(value) {
  return serializeOfferChannels(value);
}

function readVisibilityFallback() {
  try {
    if (typeof localStorage === 'undefined') return {};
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
    if (typeof localStorage === 'undefined') return;
    const map = readVisibilityFallback();
    if (visibilidad == null) {
      delete map[id];
    } else {
      map[id] = normalizeOfferVisibility(visibilidad);
    }
    localStorage.setItem(VISIBILITY_FALLBACK_KEY, JSON.stringify(map));
  } catch {}
}

function normalizeOffers(offers) {
  const fallbackMap = readVisibilityFallback();
  return (offers || []).map(o => {
    const dbVis = o?.visibilidad;
    const fbVis = fallbackMap[o?.id];
    const resolvedVis = fbVis && (!dbVis || dbVis === 'ambas') ? fbVis : (dbVis ?? fbVis);
    return {
      ...o,
      visibilidad: normalizeOfferVisibility(resolvedVis)
    };
  });
}

/**
 * Checks whether an offer is active, not expired, and configured to appear on a given public page.
 * @param {object} offer
 * @param {'ofertas'|'catalogo'|'eventos'} surface
 * @param {Date} [now]
 * @returns {boolean}
 */
export function isOfferVisibleIn(offer, surface, now = new Date()) {
  if (!offer || offer.activo === false) return false;
  if (offer.vigencia_hasta && new Date(offer.vigencia_hasta) <= now) return false;
  return parseOfferChannels(offer.visibilidad).includes(surface);
}

function readCachedOffers() {
  try {
    if (typeof localStorage === 'undefined') return [];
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

function isVisibilitySchemaError(error) {
  if (!error) return false;
  const msg = String(error.message || '').toLowerCase();
  return (
    error.code === 'PGRST204' ||
    error.code === '42703' ||
    error.code === '23514' ||
    msg.includes('visibilidad')
  );
}

/**
 * Saves (upserts) an offer to Supabase and syncs local storage.
 * Falls back cleanly if the `visibilidad` column or multi-channel check constraint has not been migrated yet.
 * @param {object} offer
 * @returns {Promise<{ success: boolean, error?: object, missingVisibilityColumn?: boolean }>}
 */
export async function saveOffer(offer) {
  const normalizedVis = normalizeOfferVisibility(offer?.visibilidad);

  const payload = {
    ...offer,
    visibilidad: normalizedVis
  };

  try {
    const { error } = await sbClient.from('ofertas').upsert(payload);
    if (error) {
      if (isVisibilitySchemaError(error)) {
        writeVisibilityFallback(offer?.id, normalizedVis);

        if (error.code === '23514') {
          const { error: legacyCheckRetry } = await sbClient.from('ofertas').upsert({
            ...payload,
            visibilidad: 'ambas'
          });
          if (!legacyCheckRetry) {
            return { success: true, missingVisibilityColumn: true };
          }
        }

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
    writeVisibilityFallback(offer?.id, null);
    return { success: true };
  } catch (err) {
    console.error('Offers: exception during upsert:', err);
    return { success: false, error: err };
  }
}

/**
 * Updates only the target channels (`visibilidad`) of an existing offer.
 * @param {string} id
 * @param {string|string[]} channels
 * @returns {Promise<{ success: boolean, error?: object, missingVisibilityColumn?: boolean }>}
 */
export async function updateOfferVisibility(id, channels) {
  const normalizedVis = normalizeOfferVisibility(channels);
  try {
    const { error } = await sbClient
      .from('ofertas')
      .update({ visibilidad: normalizedVis })
      .eq('id', id);
    if (!error) {
      writeVisibilityFallback(id, null);
      return { success: true };
    }
    if (isVisibilitySchemaError(error)) {
      writeVisibilityFallback(id, normalizedVis);
      return { success: true, missingVisibilityColumn: true };
    }
    return { success: false, error };
  } catch (err) {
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
