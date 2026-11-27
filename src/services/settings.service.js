import { sbClient } from '../supabase.js';
import { CONFIG } from '../config.js';
import { sanitizePhoneNumber } from '../utils/phone.js';

const STORAGE_KEY = 'quique_settings';

function getDefaults() {
  return {
    whatsapp_number: sanitizePhoneNumber(CONFIG.WHATSAPP_NUMBER),
    mensaje_consulta: CONFIG.MENSAJE_CONSULTA,
    mensaje_pedido_saludo: CONFIG.MENSAJE_PEDIDO.saludo,
    mensaje_pedido_pie: CONFIG.MENSAJE_PEDIDO.pie,
    auto_reply: '',
    store_status_mode: 'auto',
    store_notice: ''
  };
}

/**
 * Returns the active settings, merging cached localStorage data with defaults.
 */
export function getSettings() {
  const defaults = getDefaults();
  try {
    const cached = localStorage.getItem(STORAGE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      const mode = parsed.store_status_mode === 'force_open' || parsed.store_status_mode === 'force_closed'
        ? parsed.store_status_mode
        : 'auto';
      return {
        whatsapp_number: sanitizePhoneNumber(parsed.whatsapp_number || defaults.whatsapp_number),
        mensaje_consulta: parsed.mensaje_consulta || defaults.mensaje_consulta,
        mensaje_pedido_saludo: parsed.mensaje_pedido_saludo || defaults.mensaje_pedido_saludo,
        mensaje_pedido_pie: parsed.mensaje_pedido_pie || defaults.mensaje_pedido_pie,
        auto_reply: parsed.auto_reply || defaults.auto_reply,
        store_status_mode: mode,
        store_notice: String(parsed.store_notice || '').trim()
      };
    }
  } catch {}
  return defaults;
}

/**
 * Saves settings to both localStorage and Supabase (best-effort, with legacy column fallback).
 */
export async function saveSettings(settings) {
  const payload = {
    id: 'general',
    ...settings,
    updated_at: new Date().toISOString()
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {}

  try {
    const { error } = await sbClient.from('configuracion').upsert(payload);
    if (!error) return true;

    const msg = String(error.message || '').toLowerCase();
    if (error.code === 'PGRST204' || error.code === '42703' || msg.includes('store_status_mode') || msg.includes('store_notice')) {
      const { store_status_mode: _m, store_notice: _n, ...legacyPayload } = payload;
      const { error: retryErr } = await sbClient.from('configuracion').upsert(legacyPayload);
      return !retryErr;
    }
    return false;
  } catch (e) {
    console.warn('Settings: could not persist to Supabase:', e);
    return false;
  }
}

/**
 * Fetches fresh settings from Supabase and updates localStorage cache.
 */
export async function syncSettings(onUpdate) {
  try {
    const { data, error } = await sbClient
      .from('configuracion')
      .select('*')
      .eq('id', 'general')
      .single();

    if (!error && data) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      } catch {}
      onUpdate?.();
    }
  } catch (e) {
    console.warn('Settings: sync failed, using cached data:', e);
  }
}
