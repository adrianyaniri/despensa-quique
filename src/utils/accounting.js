import {
  calculateConsignmentTotals,
  getOrderReferenceTag,
  normalizePaymentMethod
} from '../services/consignments.service.js';

export const ARGENTINA_TZ = 'America/Argentina/Buenos_Aires';

const arDateFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: ARGENTINA_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
});

const PAYMENT_METHOD_LABELS = {
  efectivo: 'Efectivo',
  transferencia: 'Transferencia / Alias',
  sin_especificar: 'Sin especificar'
};

/**
 * Converts a Date, ISO timestamp, or YYYY-MM-DD string to an Argentina calendar key (`YYYY-MM-DD`).
 * @param {string|Date|number|null|undefined} input
 * @returns {string}
 */
export function toArgentinaDateKey(input) {
  if (!input) return '';
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return trimmed;
    }
  }

  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return '';

  const parts = arDateFormatter.formatToParts(date);
  const year = parts.find(p => p.type === 'year')?.value;
  const month = parts.find(p => p.type === 'month')?.value;
  const day = parts.find(p => p.type === 'day')?.value;
  if (!year || !month || !day) return '';
  return `${year}-${month}-${day}`;
}

function parseDateKeyToUtcMs(dateKey) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return Number.NaN;
  const [y, m, d] = dateKey.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

/**
 * Checks whether an Argentina calendar key (`YYYY-MM-DD`) falls within the selected period.
 * @param {string} dateKey
 * @param {'hoy'|'7d'|'mes'|'mes_anterior'|'todo'} [period]
 * @param {Date} [now]
 * @returns {boolean}
 */
export function isDateKeyInPeriod(dateKey, period = 'mes', now = new Date()) {
  if (period === 'todo') return true;
  if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return false;

  const todayKey = toArgentinaDateKey(now);
  if (!todayKey) return false;

  if (period === 'hoy') {
    return dateKey === todayKey;
  }

  if (period === '7d') {
    const targetMs = parseDateKeyToUtcMs(dateKey);
    const todayMs = parseDateKeyToUtcMs(todayKey);
    const diffDays = (todayMs - targetMs) / 86400000;
    return diffDays >= 0 && diffDays <= 6;
  }

  if (period === 'mes') {
    return dateKey.slice(0, 7) === todayKey.slice(0, 7);
  }

  if (period === 'mes_anterior') {
    const [y, m] = todayKey.split('-').map(Number);
    const prevYear = m === 1 ? y - 1 : y;
    const prevMonth = m === 1 ? 12 : m - 1;
    const prevPrefix = `${prevYear}-${String(prevMonth).padStart(2, '0')}`;
    return dateKey.slice(0, 7) === prevPrefix;
  }

  return true;
}

/**
 * Extracts normalized `[pedido #...]` reference tags from non-cancelled consignments
 * so salon orders already converted to consignments are not double-counted.
 * @param {Array<object>} consignments
 * @returns {Set<string>}
 */
export function getLinkedOrderTags(consignments = []) {
  const tags = new Set();
  for (const c of consignments) {
    if (!c || c.estado === 'cancelado') continue;
    const notes = String(c.notas || '');
    const matches = notes.match(/\[pedido #[^\]]+\]/gi);
    if (matches) {
      for (const m of matches) {
        tags.add(m.toLowerCase());
      }
    }
  }
  return tags;
}

/**
 * Returns true when an order has already been transferred to an active/liquidated consignment.
 * @param {object} order
 * @param {Set<string>} linkedTags
 * @returns {boolean}
 */
export function isOrderLinkedToConsignment(order, linkedTags) {
  if (!order || !order.id || !(linkedTags instanceof Set) || linkedTags.size === 0) {
    return false;
  }
  const tag = getOrderReferenceTag(order.id).toLowerCase();
  return Boolean(tag && linkedTags.has(tag));
}

function getConsignmentConsumedAmount(consignment) {
  const items = Array.isArray(consignment?.items) ? consignment.items : [];
  if (items.length > 0) {
    return calculateConsignmentTotals(items).totalConsumido;
  }
  return Math.max(0, Math.round(Number(consignment?.total_consumido || 0)));
}

function getPaymentMethodBucket(value, notes = '') {
  const normalized = normalizePaymentMethod(value, notes);
  return normalized || 'sin_especificar';
}

/**
 * Computes revenue, pending receivables, channel/payment breakdowns, movement ledger,
 * and global business counters for the `/admin` dashboard & Contabilidad tab.
 *
 * @param {{ orders?: Array<object>, consignments?: Array<object>, period?: string, now?: Date }} params
 */
export function computeAccountingSummary({
  orders = [],
  consignments = [],
  period = 'mes',
  now = new Date()
} = {}) {
  const safeOrders = Array.isArray(orders) ? orders : [];
  const safeConsignments = Array.isArray(consignments) ? consignments : [];
  const linkedTags = getLinkedOrderTags(safeConsignments);
  const todayKey = toArgentinaDateKey(now);

  let ordersCollectedTotal = 0;
  let ordersCollectedCount = 0;
  let consignmentsCollectedTotal = 0;
  let consignmentsCollectedCount = 0;

  let pendingOrdersTotal = 0;
  let pendingOrdersCount = 0;
  let pendingConsignmentsTotal = 0;
  let pendingConsignmentsCount = 0;

  let ordersPendingCount = 0;
  let ordersDeliveredCount = 0;
  let ordersTodayCount = 0;
  let ordersTodayTotal = 0;

  let consignmentsOpenCount = 0;
  let consignmentsOpenTotal = 0;
  let consignmentsLiquidatedCount = 0;
  let consignmentsLiquidatedTotal = 0;

  const byPaymentMethod = {
    efectivo: { count: 0, total: 0, label: PAYMENT_METHOD_LABELS.efectivo },
    transferencia: { count: 0, total: 0, label: PAYMENT_METHOD_LABELS.transferencia },
    sin_especificar: { count: 0, total: 0, label: PAYMENT_METHOD_LABELS.sin_especificar }
  };

  const movements = [];

  for (const order of safeOrders) {
    if (!order) continue;
    const estado = order.estado || 'nuevo';
    const orderAmount = Math.max(0, Math.round(Number(order.total || 0)));
    const orderCreatedKey = toArgentinaDateKey(order.created_at);
    const linked = isOrderLinkedToConsignment(order, linkedTags);

    if ((estado === 'nuevo' || estado === 'preparando') && !linked) {
      ordersPendingCount += 1;
    }
    if (estado === 'entregado') {
      ordersDeliveredCount += 1;
    }
    if (estado !== 'cancelado' && orderCreatedKey && orderCreatedKey === todayKey) {
      ordersTodayCount += 1;
      ordersTodayTotal += orderAmount;
    }

    if (estado === 'cancelado' || linked) {
      continue;
    }

    if (estado === 'nuevo' || estado === 'preparando' || estado === 'listo') {
      pendingOrdersCount += 1;
      pendingOrdersTotal += orderAmount;
      continue;
    }

    if (estado === 'entregado') {
      const dateIso = order.updated_at || order.created_at || '';
      const dateKey = toArgentinaDateKey(dateIso);
      if (!isDateKeyInPeriod(dateKey, period, now)) continue;

      const payBucket = getPaymentMethodBucket(order.medio_pago, order.notas);
      ordersCollectedCount += 1;
      ordersCollectedTotal += orderAmount;
      byPaymentMethod[payBucket].count += 1;
      byPaymentMethod[payBucket].total += orderAmount;

      const sourceLabel = order.canal === 'eventos'
        ? 'Pedido Salón'
        : order.canal === 'ofertas'
          ? 'Pedido Ofertas'
          : 'Pedido Tienda';

      movements.push({
        id: String(order.id || ''),
        source: 'pedido',
        sourceLabel,
        dateIso: String(dateIso || dateKey),
        dateKey,
        cliente: String(order.cliente_nombre || 'Cliente'),
        medioPago: payBucket === 'sin_especificar' ? null : payBucket,
        medioPagoLabel: PAYMENT_METHOD_LABELS[payBucket],
        amount: orderAmount
      });
    }
  }

  for (const consig of safeConsignments) {
    if (!consig) continue;
    const estado = consig.estado || 'entregado';
    if (estado === 'cancelado') continue;

    const amount = getConsignmentConsumedAmount(consig);

    if (estado === 'pendiente' || estado === 'entregado') {
      consignmentsOpenCount += 1;
      consignmentsOpenTotal += amount;
      pendingConsignmentsCount += 1;
      pendingConsignmentsTotal += amount;
      continue;
    }

    if (estado === 'liquidado') {
      consignmentsLiquidatedCount += 1;
      consignmentsLiquidatedTotal += amount;

      // Impute liquidated consignments to the paid date (`liquidado_at`), not `fecha_evento`.
      const dateIso = consig.liquidado_at || consig.updated_at || consig.created_at || '';
      const dateKey = toArgentinaDateKey(dateIso);
      if (!isDateKeyInPeriod(dateKey, period, now)) continue;

      const payBucket = getPaymentMethodBucket(consig.medio_pago, consig.notas);
      consignmentsCollectedCount += 1;
      consignmentsCollectedTotal += amount;
      byPaymentMethod[payBucket].count += 1;
      byPaymentMethod[payBucket].total += amount;

      movements.push({
        id: String(consig.id || ''),
        source: 'consignacion',
        sourceLabel: 'Consignación Salón',
        dateIso: String(dateIso || dateKey),
        dateKey,
        cliente: String(consig.salon_nombre || 'Salón / Evento'),
        medioPago: payBucket === 'sin_especificar' ? null : payBucket,
        medioPagoLabel: PAYMENT_METHOD_LABELS[payBucket],
        amount
      });
    }
  }

  movements.sort((a, b) => String(b.dateIso || b.dateKey).localeCompare(String(a.dateIso || a.dateKey)));

  const collectedTotal = ordersCollectedTotal + consignmentsCollectedTotal;
  const collectedCount = ordersCollectedCount + consignmentsCollectedCount;
  const averageTicket = collectedCount > 0 ? Math.round(collectedTotal / collectedCount) : 0;

  return {
    period,
    collectedTotal,
    collectedCount,
    averageTicket,
    ordersCollectedTotal,
    ordersCollectedCount,
    consignmentsCollectedTotal,
    consignmentsCollectedCount,
    pendingTotal: pendingOrdersTotal + pendingConsignmentsTotal,
    pendingOrdersTotal,
    pendingOrdersCount,
    pendingConsignmentsTotal,
    pendingConsignmentsCount,
    byPaymentMethod,
    movements,
    totals: {
      ordersCount: safeOrders.length,
      ordersPendingCount,
      ordersDeliveredCount,
      ordersTodayCount,
      ordersTodayTotal,
      consignmentsCount: safeConsignments.length,
      consignmentsOpenCount,
      consignmentsOpenTotal,
      consignmentsLiquidatedCount,
      consignmentsLiquidatedTotal
    }
  };
}

/**
 * Formats accounting movements into tabular objects ready for XLSX/CSV export.
 * @param {Array<object>} movements
 * @returns {Array<object>}
 */
export function buildAccountingExportRows(movements = []) {
  return movements.map(m => ({
    Fecha: m.dateKey || '-',
    Origen: m.sourceLabel || '-',
    'Cliente / Salón': m.cliente || '-',
    'Medio de pago': m.medioPagoLabel || 'Sin especificar',
    'Monto ($)': Number(m.amount || 0)
  }));
}
