import { sbClient } from '../supabase.js';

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
  const payload = {
    canal: order.canal || 'tienda',
    cliente_nombre: String(order.cliente_nombre).trim(),
    modalidad_entrega: order.modalidad_entrega || 'retiro',
    direccion: order.direccion ? String(order.direccion).trim() : null,
    fecha_evento: order.fecha_evento || null,
    medio_pago: order.medio_pago || null,
    notas: order.notas ? String(order.notas).trim() : null,
    items: Array.isArray(order.items) ? order.items : [],
    total: Number(order.total || 0),
    estado: 'nuevo'
  };

  const localList = readLocalOrders();
  localList.unshift({
    id: localId,
    ...payload,
    created_at: new Date().toISOString()
  });
  writeLocalOrders(localList);

  try {
    const { data, error } = await sbClient.from('pedidos').insert(payload).select('*').maybeSingle();
    if (error) {
      console.warn('Orders: could not log WhatsApp order:', error.message || error);
      return { success: false };
    }
    if (data?.id) {
      const updated = readLocalOrders().map(item => (item.id === localId ? data : item));
      writeLocalOrders(updated);
    }
    return { success: true };
  } catch (err) {
    console.warn('Orders: exception logging order:', err);
    return { success: false };
  }
}

/**
 * Fetches recent orders for `/admin`.
 * @returns {Promise<{ orders: Array<object>, missingTable: boolean }>}
 */
export async function fetchOrders() {
  try {
    const { data, error } = await sbClient
      .from('pedidos')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200);

    if (!error && Array.isArray(data)) {
      writeLocalOrders(data);
      return { orders: data, missingTable: false };
    }

    if (isMissingOrdersTable(error)) {
      return { orders: readLocalOrders(), missingTable: true };
    }
  } catch (err) {
    console.warn('Orders: error fetching orders:', err);
  }
  return { orders: readLocalOrders(), missingTable: false };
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
