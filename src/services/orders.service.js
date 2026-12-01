import { sbClient } from '../supabase.js';
import { CONFIG } from '../config.js';

const LOCAL_ORDERS_KEY = 'quique_pedidos_local_v1';
const RAPID_SUBMIT_WINDOW_MS = 4000;
const PENDING_RETRY_GRACE_MS = 5000;

let lastSubmission = { fp: '', at: 0 };
let inFlightFetchOrders = null;

export function resetOrderSyncState() {
  lastSubmission = { fp: '', at: 0 };
  inFlightFetchOrders = null;
}

/**
 * Builds a stable order fingerprint used to prevent accidental double-submissions
 * and cross-tab retry duplicates.
 * @param {object} order
 * @returns {string}
 */
export function buildOrderFingerprint(order = {}) {
  const canal = String(order.canal || 'tienda').trim().toLowerCase();
  const cliente = String(order.cliente_nombre || '').trim().toLowerCase();
  const total = Math.round(Number(order.total || 0));
  const entrega = String(order.modalidad_entrega || 'retiro').trim().toLowerCase();
  const items = Array.isArray(order.items)
    ? order.items.map(it => ({
        id: String(it.id || ''),
        title: String(it.title || it.nombre || '').trim().toLowerCase(),
        qty: Number(it.qty || 0),
        grams: Number(it.grams || 0),
        price: Number(it.price || 0)
      }))
    : [];
  return JSON.stringify({ canal, cliente, total, entrega, items });
}

/**
 * Checks whether a local pending order is already present in the remote Supabase dataset.
 * @param {object} localOrder
 * @param {Array<object>} remoteOrders
 * @param {number} [windowMs]
 * @returns {boolean}
 */
export function isOrderAlreadyInRemote(localOrder, remoteOrders = [], windowMs = 10 * 60 * 1000) {
  if (!localOrder || !Array.isArray(remoteOrders) || !remoteOrders.length) return false;
  const localFp = buildOrderFingerprint(localOrder);
  const localTs = Date.parse(localOrder.created_at || '');

  return remoteOrders.some(remote => {
    if (!remote) return false;
    if (buildOrderFingerprint(remote) !== localFp) return false;
    const remoteTs = Date.parse(remote.created_at || '');
    if (Number.isNaN(localTs) || Number.isNaN(remoteTs)) return true;
    return Math.abs(remoteTs - localTs) <= windowMs;
  });
}

function readLocalOrders() {
  try {
    if (typeof globalThis === 'undefined' || !globalThis.localStorage) return [];
    const raw = globalThis.localStorage.getItem(LOCAL_ORDERS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalOrders(list) {
  try {
    if (typeof globalThis === 'undefined' || !globalThis.localStorage) return;
    globalThis.localStorage.setItem(LOCAL_ORDERS_KEY, JSON.stringify(list.slice(0, 150)));
  } catch {}
}

function isMissingOrdersTable(error) {
  if (!error) return false;
  const msg = String(error.message || '').toLowerCase();
  return error.code === 'PGRST205' || error.code === '42P01' || msg.includes('pedidos');
}

function stripOrderMeta(order) {
  return {
    canal: order.canal || 'tienda',
    cliente_nombre: String(order.cliente_nombre || '').trim(),
    modalidad_entrega: order.modalidad_entrega || 'retiro',
    direccion: order.direccion ? String(order.direccion).trim() : null,
    fecha_evento: order.fecha_evento || null,
    medio_pago: order.medio_pago || null,
    notas: order.notas ? String(order.notas).trim() : null,
    items: Array.isArray(order.items) ? order.items : [],
    total: Number(order.total || 0),
    estado: order.estado || 'nuevo'
  };
}

async function postOrderToSupabase(payload) {
  try {
    // Do not chain `.select('*')` here: anonymous visitors only have INSERT RLS on `public.pedidos`.
    const { error } = await sbClient.from('pedidos').insert(payload);
    if (!error) return { success: true };
    console.warn('Orders: sbClient insert warning:', error.message || error);
  } catch (err) {
    console.warn('Orders: sbClient insert exception:', err);
  }

  if (CONFIG.SUPABASE_URL && CONFIG.SUPABASE_ANON_KEY && typeof fetch === 'function') {
    try {
      const endpoint = `${CONFIG.SUPABASE_URL.replace(/\/+$/, '')}/rest/v1/pedidos`;
      const res = await fetch(endpoint, {
        method: 'POST',
        keepalive: true,
        headers: {
          apikey: CONFIG.SUPABASE_ANON_KEY,
          Authorization: `Bearer ${CONFIG.SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal'
        },
        body: JSON.stringify(payload)
      });
      if (res.ok) return { success: true };
      const errText = await res.text().catch(() => '');
      console.warn('Orders: keepalive POST rejected:', res.status, errText);
    } catch (err) {
      console.warn('Orders: keepalive POST error:', err);
    }
  }

  return { success: false };
}

/**
 * Best-effort async order logging to Supabase `public.pedidos` + local backup.
 * Posts to Supabase before touching localStorage so cross-tab `storage` listeners
 * never race and re-insert the same pending order twice.
 *
 * @param {object} order
 * @param {{ postOrder?: Function }} [deps]
 * @returns {Promise<{ success: boolean, deduplicated?: boolean }>}
 */
export async function recordWhatsAppOrder(order, deps = {}) {
  if (!order || !order.cliente_nombre) {
    return { success: false };
  }

  const postFn = typeof deps.postOrder === 'function' ? deps.postOrder : postOrderToSupabase;
  const localId = order.id || `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const payload = stripOrderMeta({ ...order, estado: 'nuevo' });
  const fp = buildOrderFingerprint(payload);
  const nowMs = Date.now();

  if (lastSubmission.fp === fp && (nowMs - lastSubmission.at) < RAPID_SUBMIT_WINDOW_MS) {
    return { success: true, deduplicated: true };
  }
  lastSubmission = { fp, at: nowMs };

  const res = await postFn(payload);
  const entry = {
    id: localId,
    ...payload,
    created_at: new Date(nowMs).toISOString(),
    ...(res.success ? {} : { _pendingSync: true })
  };

  const localList = readLocalOrders().filter(item => item && item.id !== localId);
  localList.unshift(entry);
  writeLocalOrders(localList);

  return res;
}

async function fetchRemoteOrdersDefault() {
  try {
    const { data, error } = await sbClient
      .from('pedidos')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(1000);

    if (!error && Array.isArray(data)) {
      return { data, missingTable: false };
    }
    if (isMissingOrdersTable(error)) {
      return { data: null, missingTable: true };
    }
  } catch (err) {
    console.warn('Orders: error fetching orders:', err);
  }
  return { data: null, missingTable: false };
}

async function runFetchOrders(deps = {}) {
  const fetchFn = typeof deps.fetchRemote === 'function' ? deps.fetchRemote : fetchRemoteOrdersDefault;
  const postFn = typeof deps.postOrder === 'function' ? deps.postOrder : postOrderToSupabase;
  const nowMs = typeof deps.nowMs === 'number' ? deps.nowMs : Date.now();

  const initialRemote = await fetchFn();
  const localBefore = readLocalOrders();

  if (initialRemote.missingTable) {
    return { orders: localBefore, missingTable: true };
  }

  if (!Array.isArray(initialRemote.data)) {
    return { orders: localBefore, missingTable: false };
  }

  let remoteData = initialRemote.data;
  const pendingLocal = localBefore.filter(o => o && o._pendingSync === true);
  const stillPending = [];
  let didSyncAny = false;

  for (const pending of pendingLocal) {
    if (isOrderAlreadyInRemote(pending, remoteData)) {
      continue;
    }

    const pendingTs = Date.parse(pending.created_at || '');
    const isWithinGraceWindow = !Number.isNaN(pendingTs) && (nowMs - pendingTs) < PENDING_RETRY_GRACE_MS;
    if (isWithinGraceWindow) {
      stillPending.push(pending);
      continue;
    }

    const synced = await postFn(stripOrderMeta(pending));
    if (synced.success) {
      didSyncAny = true;
    } else {
      stillPending.push(pending);
    }
  }

  if (didSyncAny) {
    const refreshed = await fetchFn();
    if (Array.isArray(refreshed.data)) {
      remoteData = refreshed.data;
    }
  }

  const merged = [...stillPending, ...remoteData];
  writeLocalOrders(merged);
  return { orders: merged, missingTable: false };
}

/**
 * Fetches recent orders for `/admin`, deduplicating concurrent calls and retrying
 * offline `_pendingSync` orders only when absent in Supabase and past the grace window.
 * @param {{ fetchRemote?: Function, postOrder?: Function, nowMs?: number, dedupe?: boolean }} [deps]
 * @returns {Promise<{ orders: Array<object>, missingTable: boolean }>}
 */
export function fetchOrders(deps = {}) {
  const dedupe = deps.dedupe !== false;

  if (dedupe && inFlightFetchOrders) {
    return inFlightFetchOrders;
  }

  const promise = runFetchOrders(deps);
  if (!dedupe) {
    return promise;
  }

  inFlightFetchOrders = promise.finally(() => {
    inFlightFetchOrders = null;
  });
  return inFlightFetchOrders;
}

/**
 * Updates order status (`nuevo` | `preparando` | `listo` | `entregado` | `cancelado`).
 * @param {string} id
 * @param {string} estado
 * @returns {Promise<{ success: boolean }>}
 */
export async function updateOrderStatus(id, estado) {
  const local = readLocalOrders().map(o => (String(o.id) === String(id) ? { ...o, estado } : o));
  writeLocalOrders(local);

  if (String(id).startsWith('local-')) {
    return { success: true };
  }

  try {
    const { error } = await sbClient.from('pedidos').update({ estado }).eq('id', id);
    return { success: !error };
  } catch {
    return { success: false };
  }
}

/**
 * Deletes an order record by ID.
 * @param {string} id
 * @returns {Promise<{ success: boolean }>}
 */
export async function deleteOrder(id) {
  const local = readLocalOrders().filter(o => String(o.id) !== String(id));
  writeLocalOrders(local);

  if (String(id).startsWith('local-')) {
    return { success: true };
  }

  try {
    const { error } = await sbClient.from('pedidos').delete().eq('id', id);
    return { success: !error };
  } catch {
    return { success: false };
  }
}
