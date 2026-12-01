import { sbClient } from '../supabase.js';
import { CONFIG } from '../config.js';

const LOCAL_ORDERS_KEY = 'quique_pedidos_local_v1';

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
 * Never blocks or throws into the WhatsApp checkout gesture.
 *
 * @param {object} order
 * @returns {Promise<{ success: boolean }>}
 */
export async function recordWhatsAppOrder(order) {
  if (!order || !order.cliente_nombre) {
    return { success: false };
  }

  const localId = order.id || `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const payload = stripOrderMeta({ ...order, estado: 'nuevo' });

  const localList = readLocalOrders();
  localList.unshift({
    id: localId,
    ...payload,
    _pendingSync: true,
    created_at: new Date().toISOString()
  });
  writeLocalOrders(localList);

  const res = await postOrderToSupabase(payload);
  if (res.success) {
    const updated = readLocalOrders().map(item => {
      if (item.id !== localId) return item;
      const { _pendingSync: _ignored, ...rest } = item;
      return rest;
    });
    writeLocalOrders(updated);
  }
  return res;
}

/**
 * Fetches recent orders for `/admin`, preserving and retrying any unsynced local orders.
 * @returns {Promise<{ orders: Array<object>, missingTable: boolean }>}
 */
export async function fetchOrders() {
  const localBefore = readLocalOrders();
  const pendingLocal = localBefore.filter(o => o && o._pendingSync === true);

  if (pendingLocal.length > 0) {
    for (const pending of pendingLocal) {
      const synced = await postOrderToSupabase(stripOrderMeta(pending));
      if (synced.success) {
        delete pending._pendingSync;
      }
    }
    writeLocalOrders(localBefore);
  }

  const stillPending = localBefore.filter(o => o && o._pendingSync === true);

  try {
    const { data, error } = await sbClient
      .from('pedidos')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200);

    if (!error && Array.isArray(data)) {
      const merged = [...stillPending, ...data];
      writeLocalOrders(merged);
      return { orders: merged, missingTable: false };
    }

    if (isMissingOrdersTable(error)) {
      return { orders: localBefore, missingTable: true };
    }
  } catch (err) {
    console.warn('Orders: error fetching orders:', err);
  }
  return { orders: localBefore, missingTable: false };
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
