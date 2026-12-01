import { sbClient } from '../supabase.js';
import { formatPrice } from '../utils/formatters.js';

const STORAGE_KEY = 'quique_consignaciones_v1';

function readLocalConsignments() {
  try {
    if (typeof globalThis === 'undefined' || !globalThis.localStorage) return [];
    const raw = globalThis.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalConsignments(list) {
  try {
    if (typeof globalThis === 'undefined' || !globalThis.localStorage) return;
    globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {}
}

/**
 * Computes consumed units and ARS totals from delivered & returned quantities.
 * @param {Array<object>} items
 */
export function calculateConsignmentTotals(items = []) {
  let totalEstimado = 0;
  let totalConsumido = 0;
  let totalUnidadesEntregadas = 0;
  let totalUnidadesDevueltas = 0;

  const calculated = items.map(item => {
    const precioUnit = Math.max(0, Number(item.precio_unitario || 0));
    const entregados = Math.max(0, Number(item.entregados || 0));
    const sinDevolucion = item.sin_devolucion === true || item.salon_modalidad === 'directa';
    const devueltos = sinDevolucion
      ? 0
      : Math.min(entregados, Math.max(0, Number(item.devueltos || 0)));
    const consumidos = entregados - devueltos;
    const subtotalEstimado = Math.round(entregados * precioUnit);
    const subtotalConsumido = Math.round(consumidos * precioUnit);

    totalEstimado += subtotalEstimado;
    totalConsumido += subtotalConsumido;
    totalUnidadesEntregadas += entregados;
    totalUnidadesDevueltas += devueltos;

    return {
      ...item,
      sin_devolucion: sinDevolucion,
      precio_unitario: precioUnit,
      entregados,
      devueltos,
      consumidos,
      subtotalEstimado,
      subtotalConsumido
    };
  });

  return {
    items: calculated,
    totalEstimado,
    totalConsumido,
    totalUnidadesEntregadas,
    totalUnidadesDevueltas
  };
}

/**
 * Returns the short reference tag stored in `consignaciones.notas` to link an order.
 * @param {string|number|null|undefined} orderId
 * @returns {string}
 */
export function getOrderReferenceTag(orderId) {
  if (!orderId) return '';
  return `[Pedido #${String(orderId).slice(0, 8)}]`;
}

/**
 * Converts a registered salon order (`pedidos`) into a consignment payload ready to save.
 * @param {object} order
 * @returns {object}
 */
export function buildConsignmentFromOrder(order = {}) {
  const rawItems = Array.isArray(order.items) ? order.items : [];
  const items = rawItems.map(it => {
    const title = it.title || it.nombre || 'Producto';
    const salonModalidad = it.salonMode || it.salon_modalidad || 'consignacion';
    const sinDevolucion = it.sin_devolucion === true || salonModalidad === 'directa';

    if (it.unit === 'kg') {
      const grams = Math.max(100, Number(it.grams || 200));
      const subtotal = Math.round((Number(it.price || 0) / 1000) * grams);
      return {
        id: it.id || '',
        nombre: `${title} (${grams} g)`,
        unidad: 'c/u',
        precio_unitario: subtotal,
        entregados: 1,
        devueltos: 0,
        sin_devolucion: sinDevolucion,
        salon_modalidad: salonModalidad
      };
    }

    return {
      id: it.id || '',
      nombre: title,
      unidad: it.unit || 'c/u',
      precio_unitario: Math.max(0, Number(it.price || 0)),
      entregados: Math.max(1, Number(it.qty || 1)),
      devueltos: 0,
      sin_devolucion: sinDevolucion,
      salon_modalidad: salonModalidad
    };
  });

  const noteParts = [];
  if (order.direccion) noteParts.push(`Dir: ${String(order.direccion).trim()}`);
  if (order.medio_pago) {
    const payLabel = order.medio_pago === 'efectivo' ? 'Efectivo' : 'Transferencia / Alias';
    noteParts.push(`Pago: ${payLabel}`);
  }
  if (order.notas) noteParts.push(String(order.notas).trim());
  const refTag = getOrderReferenceTag(order.id);
  if (refTag) noteParts.push(refTag);

  return {
    salon_nombre: String(order.cliente_nombre || '').trim() || 'Salón / Evento',
    fecha_evento: order.fecha_evento || null,
    contacto: null,
    estado: order.estado === 'entregado' ? 'entregado' : 'pendiente',
    items,
    notas: noteParts.join(' · ') || null
  };
}

/**
 * Formats a clear WhatsApp settlement message for a salon consignment.
 * @param {object} record
 * @returns {string}
 */
export function buildConsignmentSummaryText(record = {}) {
  const totals = calculateConsignmentTotals(record.items || []);
  const lines = [
    `*Despensa Quique — Liquidación de Consignación*`,
    `Salón / Evento: ${record.salon_nombre || '-'}`
  ];

  if (record.fecha_evento) {
    lines.push(`Fecha del evento: ${record.fecha_evento}`);
  }

  lines.push('');
  for (const it of totals.items) {
    if (it.sin_devolucion) {
      lines.push(
        `• ${it.nombre} (venta directa): ${it.entregados} × ${formatPrice(it.precio_unitario)} = ${formatPrice(it.subtotalConsumido)}`
      );
    } else {
      lines.push(
        `• ${it.nombre}: ${it.consumidos} consumidos (${it.entregados} entr. - ${it.devueltos} dev.) × ${formatPrice(it.precio_unitario)} = ${formatPrice(it.subtotalConsumido)}`
      );
    }
  }

  lines.push('');
  lines.push(`Total entregado estimado: ${formatPrice(totals.totalEstimado)}`);
  lines.push(`*Total consumido a abonar: ${formatPrice(totals.totalConsumido)}*`);

  if (record.notas) {
    lines.push(`Notas: ${record.notas}`);
  }

  return lines.join('\n');
}

export async function fetchConsignments() {
  try {
    const { data, error } = await sbClient
      .from('consignaciones')
      .select('*')
      .order('created_at', { ascending: false });

    if (!error && Array.isArray(data)) {
      writeLocalConsignments(data);
      return { consignments: data, missingTable: false };
    }

    const msg = String(error?.message || '').toLowerCase();
    if (error?.code === 'PGRST205' || error?.code === '42P01' || msg.includes('consignaciones')) {
      return { consignments: readLocalConsignments(), missingTable: true };
    }
  } catch (err) {
    console.warn('Consignments: error fetching:', err);
  }
  return { consignments: readLocalConsignments(), missingTable: false };
}

export async function saveConsignment(record) {
  const totals = calculateConsignmentTotals(record.items || []);
  const isLocalOnlyId = record.id && String(record.id).startsWith('local-');

  const payload = {
    salon_nombre: String(record.salon_nombre || '').trim(),
    fecha_evento: record.fecha_evento || null,
    contacto: record.contacto ? String(record.contacto).trim() : null,
    estado: record.estado || 'entregado',
    items: totals.items,
    total_estimado: totals.totalEstimado,
    total_consumido: totals.totalConsumido,
    notas: record.notas ? String(record.notas).trim() : null,
    updated_at: new Date().toISOString()
  };

  if (record.id && !isLocalOnlyId) {
    payload.id = record.id;
  }

  try {
    const { data, error } = await sbClient
      .from('consignaciones')
      .upsert(payload)
      .select('*')
      .maybeSingle();

    if (!error && data) {
      const list = readLocalConsignments().filter(c => c.id !== data.id && c.id !== record.id);
      list.unshift(data);
      writeLocalConsignments(list);
      return { success: true, data };
    }
  } catch (err) {
    console.warn('Consignments: fallback to localStorage:', err);
  }

  const fallbackRecord = {
    id: record.id || `local-${Date.now()}`,
    ...payload,
    created_at: record.created_at || new Date().toISOString()
  };
  const list = readLocalConsignments().filter(c => c.id !== fallbackRecord.id);
  list.unshift(fallbackRecord);
  writeLocalConsignments(list);
  return { success: true, data: fallbackRecord, localFallback: true };
}

export async function deleteConsignment(id) {
  const list = readLocalConsignments().filter(c => String(c.id) !== String(id));
  writeLocalConsignments(list);

  if (String(id).startsWith('local-')) {
    return { success: true };
  }

  try {
    const { error } = await sbClient.from('consignaciones').delete().eq('id', id);
    return { success: !error };
  } catch {
    return { success: false };
  }
}
