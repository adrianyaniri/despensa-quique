import { fetchOrders, updateOrderStatus, deleteOrder } from '../../services/orders.service.js';
import {
  createConsignmentFromOrder,
  findConsignmentForOrder,
  syncConsignmentStatusFromOrder
} from './admin-consignments.js';
import { updateAccountingData } from './admin-accounting.js';
import { toArgentinaDateKey } from '../../utils/accounting.js';
import { formatPrice } from '../../utils/formatters.js';
import { escapeHtml } from '../../utils/html.js';
import { showToast } from '../../components/toast.js';

function isSalonOrder(o) {
  return o?.canal === 'eventos' || o?.modalidad_entrega === 'consignacion';
}

let orders = [];
let activeOrderFilter = 'todos';

const STATUS_META = {
  nuevo: { label: 'Nuevo', cls: 'bg-amber-100 text-amber-950' },
  preparando: { label: 'Preparando', cls: 'bg-blue-50 text-blue-800' },
  listo: { label: 'Listo', cls: 'bg-emerald-50 text-emerald-800' },
  entregado: { label: 'Entregado', cls: 'bg-stone-100 text-stone-700' },
  cancelado: { label: 'Cancelado', cls: 'bg-rose-50 text-rose-700' }
};

const CANAL_LABELS = {
  tienda: 'Tienda',
  ofertas: 'Ofertas',
  eventos: 'Salón'
};

export async function loadOrders() {
  const listEl = document.getElementById('orders-list');
  if (listEl) {
    listEl.innerHTML = '<div class="p-8 text-center text-xs text-muted">Cargando pedidos registrados...</div>';
  }

  const { orders: loaded, missingTable } = await fetchOrders();
  orders = loaded || [];

  const noticeEl = document.getElementById('orders-sql-notice');
  if (noticeEl) {
    noticeEl.classList.toggle('hidden', !missingTable);
  }

  renderOrdersStats();
  renderOrdersFilters();
  renderOrdersList();
}

const TRASH_ICON = `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M6 6v14a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V6"/><path d="M10 11v6M14 11v6"/></svg>`;

function renderDashboardRecentOrders() {
  const container = document.getElementById('dashboard-recent-orders');
  if (!container) return;

  const recent = orders.slice(0, 5);
  if (!recent.length) {
    container.innerHTML = '<div class="px-4 py-8 text-center text-xs text-muted">Todavía no hay pedidos registrados.</div>';
    return;
  }

  container.innerHTML = recent.map(o => {
    const st = STATUS_META[o.estado] || STATUS_META.nuevo;
    const canal = CANAL_LABELS[o.canal] || 'Tienda';
    const createdDate = o.created_at
      ? new Date(o.created_at).toLocaleString('es-AR', {
          day: '2-digit',
          month: '2-digit',
          hour: '2-digit',
          minute: '2-digit'
        })
      : '';

    return `
      <div class="px-4 py-3 flex items-center justify-between gap-3">
        <div class="min-w-0 space-y-1">
          <p class="font-semibold text-xs text-espresso truncate">${escapeHtml(o.cliente_nombre || 'Sin nombre')}</p>
          <div class="flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${st.cls}">${escapeHtml(st.label)}</span>
            <span>${escapeHtml(canal)}</span>
            ${createdDate ? `<span class="tabular-nums">· ${escapeHtml(createdDate)}</span>` : ''}
          </div>
        </div>
        <span class="font-bold text-xs text-espresso tabular-nums shrink-0">${formatPrice(o.total || 0)}</span>
      </div>
    `;
  }).join('');
}

function renderOrdersStats() {
  const pendingCount = orders.filter(o => {
    if (o.estado !== 'nuevo' && o.estado !== 'preparando') return false;
    const linked = findConsignmentForOrder(o.id);
    return !(linked && linked.estado !== 'cancelado');
  }).length;
  const badge = document.getElementById('tab-badge-orders');
  if (badge) badge.textContent = pendingCount;

  const todayKey = toArgentinaDateKey(new Date());
  const todayOrders = orders.filter(
    o => toArgentinaDateKey(o.created_at) === todayKey && o.estado !== 'cancelado'
  );
  const todayTotal = todayOrders.reduce((s, o) => s + Number(o.total || 0), 0);

  renderDashboardRecentOrders();
  updateAccountingData({ orders });

  const summaryEl = document.getElementById('orders-summary-stats');
  if (!summaryEl) return;
  summaryEl.textContent = `${orders.length} registrados · Hoy: ${todayOrders.length} (${formatPrice(todayTotal)})`;
}

function renderOrdersFilters() {
  const box = document.getElementById('orders-status-filters');
  if (!box) return;

  const keys = ['todos', 'nuevo', 'preparando', 'listo', 'entregado', 'cancelado'];
  box.innerHTML = keys.map(k => {
    const active = k === activeOrderFilter;
    const label = k === 'todos' ? `Todos (${orders.length})` : `${STATUS_META[k].label} (${orders.filter(o => o.estado === k).length})`;
    return `
      <button type="button" data-order-filter="${k}"
        class="shrink-0 rounded-xl px-3 py-1.5 text-[11px] font-bold cursor-pointer transition-all ${
          active ? 'bg-espresso text-white' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
        }">
        ${escapeHtml(label)}
      </button>
    `;
  }).join('');

  box.querySelectorAll('[data-order-filter]').forEach(btn => {
    btn.addEventListener('click', () => {
      activeOrderFilter = btn.getAttribute('data-order-filter');
      renderOrdersFilters();
      renderOrdersList();
    });
  });
}

function formatOrderItems(items = []) {
  if (!Array.isArray(items) || items.length === 0) return 'Sin detalle de ítems';
  return items.map(it => {
    const title = escapeHtml(it.title || it.nombre || 'Producto');
    if (it.unit === 'kg') {
      return `${Number(it.grams || 0)}g ${title}`;
    }
    return `${Number(it.qty || 1)}x ${title}`;
  }).join(' · ');
}

function renderOrdersList() {
  const listEl = document.getElementById('orders-list');
  if (!listEl) return;

  const filtered = activeOrderFilter === 'todos'
    ? orders
    : orders.filter(o => o.estado === activeOrderFilter);

  if (!filtered.length) {
    listEl.innerHTML = `
      <div class="p-10 text-center text-xs text-muted space-y-1">
        <p class="font-bold text-espresso text-sm">Todavía no hay pedidos en esta vista</p>
        <p>Cada vez que un cliente o salón envíe su pedido por WhatsApp aparecerá acá.</p>
      </div>`;
    return;
  }

  listEl.innerHTML = filtered.map(o => {
    const status = STATUS_META[o.estado] || STATUS_META.nuevo;
    const canal = CANAL_LABELS[o.canal] || 'Tienda';
    const createdAt = o.created_at
      ? new Date(o.created_at).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
      : '';
    const safeId = escapeHtml(o.id);
    const deliveryText = o.modalidad_entrega === 'envio'
      ? `Envío: ${escapeHtml(o.direccion || 'sin dirección')}`
      : (o.modalidad_entrega === 'consignacion'
          ? `Evento: ${escapeHtml(o.fecha_evento || 'sin fecha')}${o.direccion ? ' · ' + escapeHtml(o.direccion) : ''}`
          : 'Retiro en local');
    const linkedConsig = findConsignmentForOrder(o.id);
    const hasActiveConsig = linkedConsig && linkedConsig.estado !== 'cancelado';
    const consigPill = linkedConsig?.estado === 'liquidado'
      ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800">Liquidado ✓</span>'
      : hasActiveConsig
        ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-tan-light text-espresso">En consignación</span>'
        : '';
    const consigActionLabel = linkedConsig?.estado === 'liquidado'
      ? 'Ver liquidación'
      : hasActiveConsig
        ? 'Abrir consignación'
        : 'Pasar a Consignación';

    return `
      <div class="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-stone-50/70 transition-colors">
        <div class="min-w-0 flex-1 space-y-1">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="font-extrabold text-sm text-ink">${escapeHtml(o.cliente_nombre)}</span>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-stone-100 text-stone-700">${canal}</span>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${status.cls}">${status.label}</span>
            ${consigPill}
            <span class="text-[11px] text-muted">${escapeHtml(createdAt)}</span>
          </div>
          <p class="text-xs text-stone-700">${formatOrderItems(o.items)}</p>
          <p class="text-[11px] text-muted">
            ${deliveryText} · Pago: ${escapeHtml(o.medio_pago || 'a convenir')}
            ${o.notas ? ` · Nota: ${escapeHtml(o.notas)}` : ''}
          </p>
        </div>

        <div class="flex items-center gap-2 flex-wrap shrink-0 self-end sm:self-center">
          <span class="font-black text-sm text-espresso tabular-nums mr-1">${formatPrice(o.total)}</span>
          ${(isSalonOrder(o) || hasActiveConsig) ? `
            <button type="button" data-to-consignment="${safeId}"
              class="rounded-xl border border-tan/60 bg-tan-light hover:bg-tan/30 px-3 min-h-10 text-xs font-bold text-espresso cursor-pointer transition-colors">
              ${consigActionLabel}
            </button>
          ` : ''}
          <select data-order-status="${safeId}" aria-label="Estado del pedido de ${escapeHtml(o.cliente_nombre)}"
            class="rounded-xl bg-surface-warm border border-line px-2.5 min-h-10 text-xs font-bold text-ink cursor-pointer">
            <option value="nuevo" ${o.estado === 'nuevo' ? 'selected' : ''}>Nuevo</option>
            <option value="preparando" ${o.estado === 'preparando' ? 'selected' : ''}>Preparando</option>
            <option value="listo" ${o.estado === 'listo' ? 'selected' : ''}>Listo</option>
            <option value="entregado" ${o.estado === 'entregado' ? 'selected' : ''}>Entregado</option>
            <option value="cancelado" ${o.estado === 'cancelado' ? 'selected' : ''}>Cancelado</option>
          </select>
          <button type="button" data-delete-order="${safeId}" aria-label="Eliminar pedido"
            class="size-10 rounded-xl bg-surface-warm hover:bg-rose-100 text-muted hover:text-rose-700 flex items-center justify-center cursor-pointer transition-colors">
            ${TRASH_ICON}
          </button>
        </div>
      </div>
    `;
  }).join('');

  listEl.querySelectorAll('[data-to-consignment]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-to-consignment');
      const target = orders.find(o => String(o.id) === String(id));
      if (!target) return;

      btn.disabled = true;
      document.getElementById('tab-btn-consignments')?.click();
      const res = await createConsignmentFromOrder(target, { openModal: true });
      btn.disabled = false;
      await loadOrders();

      if (res.alreadyExists) {
        showToast('Este pedido ya está en Consignaciones');
      } else {
        showToast('Consignación creada · Pedido pasado a Preparando');
      }
    });
  });

  listEl.querySelectorAll('[data-order-status]').forEach(sel => {
    sel.addEventListener('change', async (e) => {
      const id = e.target.getAttribute('data-order-status');
      const nextEstado = e.target.value;
      const res = await updateOrderStatus(id, nextEstado);
      const target = orders.find(o => String(o.id) === String(id));
      if (target) target.estado = nextEstado;

      let syncRes = { created: false, updated: false };
      if (target && (isSalonOrder(target) || findConsignmentForOrder(target.id))) {
        syncRes = await syncConsignmentStatusFromOrder(target, nextEstado);
      }

      renderOrdersStats();
      renderOrdersFilters();
      renderOrdersList();
      if (syncRes.created) {
        showToast('Entregado · Registrado automáticamente en Consignaciones');
      } else if (syncRes.updated) {
        showToast(nextEstado === 'cancelado'
          ? 'Pedido y consignación cancelados'
          : 'Entregado · Consignación actualizada');
      } else {
        showToast(res.success ? 'Estado actualizado' : 'Actualizado localmente');
      }
    });
  });

  listEl.querySelectorAll('[data-delete-order]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-delete-order');
      if (!confirm('¿Eliminar este registro de pedido?')) return;
      await deleteOrder(id);
      orders = orders.filter(o => String(o.id) !== String(id));
      renderOrdersStats();
      renderOrdersFilters();
      renderOrdersList();
      showToast('Pedido eliminado');
    });
  });
}

export function initAdminOrders() {
  document.getElementById('refresh-orders-btn')?.addEventListener('click', loadOrders);
}
