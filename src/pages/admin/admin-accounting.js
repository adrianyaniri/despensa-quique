import {
  computeAccountingSummary,
  buildAccountingExportRows,
  toArgentinaDateKey
} from '../../utils/accounting.js';
import { formatPrice } from '../../utils/formatters.js';
import { escapeHtml } from '../../utils/html.js';
import { showToast } from '../../components/toast.js';

let latestOrders = [];
let latestConsignments = [];
let catalogSummaryState = { activeProducts: null, totalProducts: null, activeOffers: null };
let activePeriod = 'mes';
let activeSourceFilter = 'todos';

export function updateCatalogKpi({ activeProducts, totalProducts, activeOffers } = {}) {
  if (typeof activeProducts === 'number') catalogSummaryState.activeProducts = activeProducts;
  if (typeof totalProducts === 'number') catalogSummaryState.totalProducts = totalProducts;
  if (typeof activeOffers === 'number') catalogSummaryState.activeOffers = activeOffers;

  const elActive = document.getElementById('stat-active');
  const elSub = document.getElementById('stat-stock-sub');
  if (elActive && catalogSummaryState.activeProducts !== null) {
    elActive.textContent = String(catalogSummaryState.activeProducts);
  }
  if (elSub) {
    const parts = [];
    if (catalogSummaryState.totalProducts !== null && catalogSummaryState.activeProducts !== null) {
      const inactive = Math.max(0, catalogSummaryState.totalProducts - catalogSummaryState.activeProducts);
      parts.push(inactive > 0 ? `${inactive} agotados` : `De ${catalogSummaryState.totalProducts} cargados`);
    }
    if (catalogSummaryState.activeOffers !== null) {
      parts.push(`${catalogSummaryState.activeOffers} ${catalogSummaryState.activeOffers === 1 ? 'oferta activa' : 'ofertas activas'}`);
    }
    if (parts.length) {
      elSub.textContent = parts.join(' · ');
    }
  }
}

const PERIOD_LABELS = {
  hoy: 'hoy',
  '7d': 'los últimos 7 días',
  mes: 'este mes',
  mes_anterior: 'el mes anterior',
  todo: 'todo el historial'
};

function renderDashboardKpis(monthlySummary) {
  const { totals } = monthlySummary;

  const revEl = document.getElementById('stat-revenue-month');
  const revSubEl = document.getElementById('stat-revenue-sub');
  if (revEl) revEl.textContent = formatPrice(monthlySummary.collectedTotal);
  if (revSubEl) {
    revSubEl.textContent = `Pedidos: ${formatPrice(monthlySummary.ordersCollectedTotal)} · Salones: ${formatPrice(monthlySummary.consignmentsCollectedTotal)}`;
  }

  const ordersTotalEl = document.getElementById('stat-orders-total');
  const ordersPillEl = document.getElementById('stat-orders-pending-pill');
  const ordersSubEl = document.getElementById('stat-orders-sub');
  if (ordersTotalEl) ordersTotalEl.textContent = String(totals.ordersCount);
  if (ordersPillEl) {
    ordersPillEl.classList.toggle('hidden', totals.ordersPendingCount === 0);
    if (totals.ordersPendingCount > 0) {
      ordersPillEl.textContent = `${totals.ordersPendingCount} por atender`;
    }
  }
  if (ordersSubEl) {
    ordersSubEl.textContent = `Hoy: ${totals.ordersTodayCount} (${formatPrice(totals.ordersTodayTotal)}) · Entregados: ${totals.ordersDeliveredCount}`;
  }

  const consigTotalEl = document.getElementById('stat-consig-total');
  const consigPillEl = document.getElementById('stat-consig-open-pill');
  const consigSubEl = document.getElementById('stat-consig-sub');
  if (consigTotalEl) consigTotalEl.textContent = String(totals.consignmentsCount);
  if (consigPillEl) {
    consigPillEl.classList.toggle('hidden', totals.consignmentsOpenCount === 0);
    if (totals.consignmentsOpenCount > 0) {
      const unit = totals.consignmentsOpenCount === 1 ? 'abierta' : 'abiertas';
      consigPillEl.textContent = `${totals.consignmentsOpenCount} ${unit}`;
    }
  }
  if (consigSubEl) {
    consigSubEl.textContent = `Por cobrar: ${formatPrice(totals.consignmentsOpenTotal)} · Cobrado: ${formatPrice(totals.consignmentsLiquidatedTotal)}`;
  }
}

function renderBreakdownRows(container, rows = []) {
  if (!container) return;
  container.innerHTML = rows.map(row => `
    <div class="px-4 py-3 flex items-center justify-between gap-3">
      <div class="min-w-0">
        <p class="text-xs font-bold text-espresso truncate">${escapeHtml(row.label)}</p>
        <p class="text-[11px] text-muted tabular-nums">${row.count} ${row.count === 1 ? 'operación' : 'operaciones'}</p>
      </div>
      <span class="font-bold text-sm text-espresso tabular-nums shrink-0">${formatPrice(row.total)}</span>
    </div>
  `).join('');
}

function formatMovementDate(m) {
  if (m.dateIso && m.dateIso.includes('T')) {
    const parsed = new Date(m.dateIso);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toLocaleString('es-AR', {
        timeZone: 'America/Argentina/Buenos_Aires',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    }
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(m.dateKey || '')) {
    const [y, mo, d] = m.dateKey.split('-');
    return `${d}/${mo}/${y}`;
  }
  return m.dateKey || '-';
}

function renderAccountingSection(summary) {
  const collectedEl = document.getElementById('acc-collected-total');
  const collectedSubEl = document.getElementById('acc-collected-sub');
  const pendingEl = document.getElementById('acc-pending-total');
  const pendingSubEl = document.getElementById('acc-pending-sub');
  const opsEl = document.getElementById('acc-ops-count');
  const avgEl = document.getElementById('acc-avg-ticket');

  if (collectedEl) collectedEl.textContent = formatPrice(summary.collectedTotal);
  if (collectedSubEl) {
    collectedSubEl.textContent = `Pedidos: ${formatPrice(summary.ordersCollectedTotal)} · Consignaciones: ${formatPrice(summary.consignmentsCollectedTotal)}`;
  }
  if (pendingEl) pendingEl.textContent = formatPrice(summary.pendingTotal);
  if (pendingSubEl) {
    pendingSubEl.textContent = `${summary.pendingOrdersCount} pedidos activos · ${summary.pendingConsignmentsCount} salones abiertos`;
  }
  if (opsEl) opsEl.textContent = String(summary.collectedCount);
  if (avgEl) avgEl.textContent = `Ticket promedio: ${formatPrice(summary.averageTicket)}`;

  renderBreakdownRows(document.getElementById('acc-by-source'), [
    {
      label: 'Pedidos (Tienda, Ofertas y Salón directo)',
      count: summary.ordersCollectedCount,
      total: summary.ordersCollectedTotal
    },
    {
      label: 'Consignaciones liquidadas (Salones)',
      count: summary.consignmentsCollectedCount,
      total: summary.consignmentsCollectedTotal
    }
  ]);

  const { efectivo, transferencia, sin_especificar: sinEsp } = summary.byPaymentMethod;
  renderBreakdownRows(document.getElementById('acc-by-payment'), [
    efectivo,
    transferencia,
    sinEsp
  ]);

  const filteredMovements = activeSourceFilter === 'todos'
    ? summary.movements
    : summary.movements.filter(m => m.source === activeSourceFilter);

  const countEl = document.getElementById('acc-movements-count');
  if (countEl) {
    countEl.textContent = `${filteredMovements.length} ${filteredMovements.length === 1 ? 'cobro' : 'cobros'}`;
  }

  const listEl = document.getElementById('accounting-movements-list');
  if (!listEl) return;

  if (!filteredMovements.length) {
    const periodLabel = PERIOD_LABELS[activePeriod] || 'el período elegido';
    listEl.innerHTML = `
      <div class="px-4 py-10 text-center text-xs text-muted space-y-1">
        <p class="font-bold text-espresso text-sm">Sin cobros registrados en ${escapeHtml(periodLabel)}</p>
        <p>Los pedidos suman cuando pasan a <strong>Entregado</strong> y las consignaciones cuando pasan a <strong>Liquidado</strong>.</p>
      </div>`;
    return;
  }

  listEl.innerHTML = filteredMovements.map(m => {
    const sourceCls = m.source === 'consignacion'
      ? 'bg-tan-light text-espresso'
      : 'bg-surface-warm text-ink';
    const payCls = m.medioPago === 'efectivo'
      ? 'bg-emerald-50 text-emerald-800'
      : m.medioPago === 'transferencia'
        ? 'bg-blue-50 text-blue-800'
        : 'bg-stone-100 text-stone-600';

    return `
      <div class="px-4 py-3 flex items-center justify-between gap-3 hover:bg-surface-warm/40 transition-colors">
        <div class="min-w-0 space-y-1">
          <p class="font-semibold text-xs text-espresso truncate">${escapeHtml(m.cliente)}</p>
          <div class="flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${sourceCls}">${escapeHtml(m.sourceLabel)}</span>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${payCls}">${escapeHtml(m.medioPagoLabel)}</span>
            <span class="tabular-nums">· ${escapeHtml(formatMovementDate(m))}</span>
          </div>
        </div>
        <span class="font-bold text-sm text-espresso tabular-nums shrink-0">${formatPrice(m.amount)}</span>
      </div>
    `;
  }).join('');
}

function renderAllAccountingViews() {
  const monthlySummary = computeAccountingSummary({
    orders: latestOrders,
    consignments: latestConsignments,
    period: 'mes'
  });
  renderDashboardKpis(monthlySummary);

  const periodSummary = activePeriod === 'mes'
    ? monthlySummary
    : computeAccountingSummary({
        orders: latestOrders,
        consignments: latestConsignments,
        period: activePeriod
      });
  renderAccountingSection(periodSummary);
}

/**
 * Updates cached orders and/or consignments and refreshes dashboard KPIs + Contabilidad.
 * @param {{ orders?: Array<object>, consignments?: Array<object> }} [payload]
 */
export function updateAccountingData({ orders, consignments } = {}) {
  if (Array.isArray(orders)) latestOrders = orders;
  if (Array.isArray(consignments)) latestConsignments = consignments;
  renderAllAccountingViews();
}

function updateFilterButtonsUI(containerSelector, attrName, activeValue, baseSizeCls) {
  document.querySelectorAll(`${containerSelector} [${attrName}]`).forEach(btn => {
    const isActive = btn.getAttribute(attrName) === activeValue;
    btn.className = isActive
      ? `${baseSizeCls} rounded-xl text-xs font-bold bg-espresso text-white cursor-pointer transition-colors`
      : `${baseSizeCls} rounded-xl text-xs font-bold bg-white border border-line text-ink hover:bg-surface-warm cursor-pointer transition-colors`;
  });
}

async function exportAccounting(format) {
  const summary = computeAccountingSummary({
    orders: latestOrders,
    consignments: latestConsignments,
    period: activePeriod
  });
  const filteredMovements = activeSourceFilter === 'todos'
    ? summary.movements
    : summary.movements.filter(m => m.source === activeSourceFilter);

  if (!filteredMovements.length) {
    showToast('No hay cobros en este período para exportar', true);
    return;
  }

  const rows = buildAccountingExportRows(filteredMovements);
  const XLSX = await import('xlsx');
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Contabilidad');

  const dateStr = toArgentinaDateKey(new Date()) || new Date().toISOString().slice(0, 10);
  if (format === 'xlsx') {
    XLSX.writeFile(workbook, `contabilidad_quique_${activePeriod}_${dateStr}.xlsx`);
    showToast(`Excel exportado (${rows.length} cobros)`);
  } else {
    XLSX.writeFile(workbook, `contabilidad_quique_${activePeriod}_${dateStr}.csv`, { bookType: 'csv' });
    showToast(`CSV exportado (${rows.length} cobros)`);
  }
}

export function initAdminAccounting() {
  document.querySelectorAll('#accounting-period-filters [data-acc-period]').forEach(btn => {
    btn.addEventListener('click', () => {
      activePeriod = btn.getAttribute('data-acc-period') || 'mes';
      updateFilterButtonsUI('#accounting-period-filters', 'data-acc-period', activePeriod, 'min-h-10 px-3.5');
      renderAllAccountingViews();
    });
  });

  document.querySelectorAll('#accounting-source-filters [data-acc-source]').forEach(btn => {
    btn.addEventListener('click', () => {
      activeSourceFilter = btn.getAttribute('data-acc-source') || 'todos';
      updateFilterButtonsUI('#accounting-source-filters', 'data-acc-source', activeSourceFilter, 'min-h-9 px-3');
      renderAllAccountingViews();
    });
  });

  document.getElementById('export-accounting-xlsx-btn')?.addEventListener('click', () => exportAccounting('xlsx'));
  document.getElementById('export-accounting-csv-btn')?.addEventListener('click', () => exportAccounting('csv'));
}
