import {
  fetchConsignments,
  saveConsignment,
  deleteConsignment,
  calculateConsignmentTotals,
  buildConsignmentSummaryText,
  buildConsignmentFromOrder,
  getOrderReferenceTag,
  extractOrderRefTag,
  resolveLinkedOrderStatus,
  normalizePaymentMethod
} from '../../services/consignments.service.js';
import { fetchOrders, updateOrderStatus } from '../../services/orders.service.js';
import { getEventProductPrice } from '../../services/products.service.js';
import { updateAccountingData } from './admin-accounting.js';
import { toArgentinaDateKey } from '../../utils/accounting.js';
import { buildWhatsAppUrl, openUrlSafe } from '../../utils/phone.js';
import { formatPrice } from '../../utils/formatters.js';
import { escapeHtml } from '../../utils/html.js';
import { showToast } from '../../components/toast.js';

let consignments = [];
let catalogProducts = [];
let editingItems = [];
let editingLiquidadoAt = null;
let onLinkedOrderSync = null;

/**
 * Finds the linked consignment record for a given order ID (preferring active/liquidated over cancelled).
 * @param {string|number|null|undefined} orderId
 * @returns {object|null}
 */
export function findConsignmentForOrder(orderId) {
  const refTag = getOrderReferenceTag(orderId).toLowerCase();
  if (!refTag || !consignments.length) return null;
  const matches = consignments.filter(c => extractOrderRefTag(c?.notas) === refTag);
  if (!matches.length) return null;
  return matches.find(c => c.estado !== 'cancelado') || matches[0];
}

async function syncLinkedOrderStatus(consignmentRecord) {
  const refTag = extractOrderRefTag(consignmentRecord?.notas);
  if (!refTag) return false;

  const { orders: allOrders } = await fetchOrders();
  const matched = (allOrders || []).find(
    o => getOrderReferenceTag(o?.id).toLowerCase() === refTag
  );
  if (!matched) return false;

  const nextEstado = resolveLinkedOrderStatus(matched.estado, consignmentRecord.estado);
  if (!nextEstado || nextEstado === matched.estado) return false;

  await updateOrderStatus(matched.id, nextEstado);
  onLinkedOrderSync?.();
  return true;
}

export function refreshConsignmentProducts(products = []) {
  catalogProducts = products;
  const select = document.getElementById('consig-prod-select');
  if (!select) return;

  const salonFirst = [...catalogProducts].sort((a, b) => Number(b.apto_consignacion === true) - Number(a.apto_consignacion === true));
  select.innerHTML = salonFirst.map(p => {
    const price = getEventProductPrice(p);
    const tag = p.apto_consignacion ? '★ Salón · ' : '';
    return `<option value="${escapeHtml(p.id)}">${tag}${escapeHtml(p.nombre)} (${formatPrice(price)})</option>`;
  }).join('');
}

export async function loadConsignments() {
  const listEl = document.getElementById('consignments-list');
  if (listEl) {
    listEl.innerHTML = '<div class="p-8 text-center text-xs text-muted">Cargando consignaciones...</div>';
  }

  const { consignments: loaded, missingTable } = await fetchConsignments();
  consignments = loaded || [];

  const noticeEl = document.getElementById('consignments-sql-notice');
  if (noticeEl) noticeEl.classList.toggle('hidden', !missingTable);

  renderConsignmentsBadge();
  renderConsignmentsList();
}

const CONSIG_ICONS = {
  trash: `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M6 6v14a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V6"/><path d="M10 11v6M14 11v6"/></svg>`,
  close: `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>`
};

function renderDashboardOpenConsignments(openItems = []) {
  const container = document.getElementById('dashboard-open-consignments');
  if (!container) return;

  const list = openItems.slice(0, 5);
  if (!list.length) {
    container.innerHTML = '<div class="px-4 py-8 text-center text-xs text-muted">No tenés salones pendientes de liquidar.</div>';
    return;
  }

  const statusLabels = {
    pendiente: { label: 'Pendiente', cls: 'bg-amber-100 text-amber-950' },
    entregado: { label: 'En evento', cls: 'bg-blue-50 text-blue-800' }
  };

  container.innerHTML = list.map(c => {
    const totals = calculateConsignmentTotals(c.items || []);
    const st = statusLabels[c.estado] || statusLabels.entregado;

    return `
      <div class="px-4 py-3 flex items-center justify-between gap-3">
        <div class="min-w-0 space-y-1">
          <p class="font-semibold text-xs text-espresso truncate">${escapeHtml(c.salon_nombre || 'Salón / Evento')}</p>
          <div class="flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${st.cls}">${escapeHtml(st.label)}</span>
            ${c.fecha_evento ? `<span class="tabular-nums">· ${escapeHtml(c.fecha_evento)}</span>` : ''}
          </div>
        </div>
        <span class="font-bold text-xs text-espresso tabular-nums shrink-0">${formatPrice(totals.totalConsumido)}</span>
      </div>
    `;
  }).join('');
}

function renderConsignmentsBadge() {
  const openItems = consignments.filter(c => c.estado === 'pendiente' || c.estado === 'entregado');
  const openCount = openItems.length;

  const badge = document.getElementById('tab-badge-consignments');
  if (badge) badge.textContent = openCount;

  renderDashboardOpenConsignments(openItems);
  updateAccountingData({ consignments });
}

function renderConsignmentsList() {
  const listEl = document.getElementById('consignments-list');
  if (!listEl) return;

  if (!consignments.length) {
    listEl.innerHTML = `
      <div class="p-10 text-center text-xs text-muted space-y-1">
        <p class="font-bold text-espresso text-sm">Todavía no hay consignaciones registradas</p>
        <p>Pasá un pedido de salón a consignación desde la pestaña Pedidos o creá una nueva arriba.</p>
      </div>`;
    return;
  }

  const statusLabels = {
    pendiente: { label: 'Pendiente', cls: 'bg-amber-100 text-amber-950' },
    entregado: { label: 'Entregado (en evento)', cls: 'bg-blue-50 text-blue-800' },
    liquidado: { label: 'Liquidado', cls: 'bg-emerald-50 text-emerald-800' },
    cancelado: { label: 'Cancelado', cls: 'bg-rose-50 text-rose-700' }
  };

  listEl.innerHTML = consignments.map(c => {
    const totals = calculateConsignmentTotals(c.items || []);
    const st = statusLabels[c.estado] || statusLabels.entregado;
    const safeId = escapeHtml(c.id);
    const payMethod = normalizePaymentMethod(c.medio_pago, c.notas);
    const payBadge = payMethod
      ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${
          payMethod === 'efectivo' ? 'bg-emerald-50 text-emerald-800' : 'bg-blue-50 text-blue-800'
        }">${payMethod === 'efectivo' ? 'Efectivo' : 'Transferencia'}</span>`
      : '';
    const paidDateKey = c.estado === 'liquidado'
      ? toArgentinaDateKey(c.liquidado_at || c.updated_at || c.created_at)
      : '';
    const paidLabel = paidDateKey && /^\d{4}-\d{2}-\d{2}$/.test(paidDateKey)
      ? `<span class="text-[11px] text-emerald-800 font-semibold tabular-nums">Cobrado ${paidDateKey.split('-').reverse().join('/')}</span>`
      : '';

    return `
      <div class="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-surface-warm/50 transition-colors">
        <div class="min-w-0 flex-1 space-y-1">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="font-extrabold text-sm text-ink">${escapeHtml(c.salon_nombre)}</span>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${st.cls}">${st.label}</span>
            ${payBadge}
            ${c.fecha_evento ? `<span class="text-xs text-muted tabular-nums">Evento: ${escapeHtml(c.fecha_evento)}</span>` : ''}
            ${paidLabel}
          </div>
          <p class="text-xs text-stone-700 tabular-nums">
            ${totals.items.length} ítem(s) · Se llevó: ${totals.totalUnidadesEntregadas} un. · Volvió cerrado: ${totals.totalUnidadesDevueltas} un.
          </p>
          <p class="text-xs text-muted tabular-nums">
            Entregado: ${formatPrice(totals.totalEstimado)} · <strong class="text-espresso">A cobrar: ${formatPrice(totals.totalConsumido)}</strong>
          </p>
        </div>

        <div class="flex items-center gap-1.5 flex-wrap shrink-0 self-end sm:self-center">
          <button type="button" data-edit-consig="${safeId}"
            class="rounded-xl border border-line bg-white hover:bg-surface-warm px-3 min-h-10 text-xs font-bold text-espresso cursor-pointer transition-colors">
            Liquidar / Editar
          </button>
          <button type="button" data-copy-consig="${safeId}"
            class="rounded-xl border border-line bg-white hover:bg-surface-warm px-3 min-h-10 text-xs font-bold text-ink cursor-pointer transition-colors">
            Copiar
          </button>
          ${c.contacto ? `
            <button type="button" data-wa-consig="${safeId}"
              class="rounded-xl bg-wa hover:bg-wa-hover text-white px-3 min-h-10 text-xs font-bold cursor-pointer transition-colors">
              WhatsApp
            </button>
          ` : ''}
          <button type="button" data-del-consig="${safeId}" aria-label="Eliminar consignación"
            class="size-10 rounded-xl bg-surface-warm hover:bg-rose-100 text-muted hover:text-rose-700 flex items-center justify-center cursor-pointer transition-colors">
            ${CONSIG_ICONS.trash}
          </button>
        </div>
      </div>
    `;
  }).join('');

  listEl.querySelectorAll('[data-edit-consig]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-edit-consig');
      const found = consignments.find(c => String(c.id) === String(id));
      if (found) openConsignmentModal(found);
    });
  });

  listEl.querySelectorAll('[data-copy-consig]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-copy-consig');
      const found = consignments.find(c => String(c.id) === String(id));
      if (!found) return;
      try {
        await navigator.clipboard.writeText(buildConsignmentSummaryText(found));
        showToast('Liquidación copiada al portapapeles');
      } catch {
        showToast('No se pudo copiar automáticamente', true);
      }
    });
  });

  listEl.querySelectorAll('[data-wa-consig]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-wa-consig');
      const found = consignments.find(c => String(c.id) === String(id));
      if (!found?.contacto) return;
      const msg = buildConsignmentSummaryText(found);
      openUrlSafe(buildWhatsAppUrl(found.contacto, msg));
    });
  });

  listEl.querySelectorAll('[data-del-consig]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-del-consig');
      if (!confirm('¿Eliminar esta consignación?')) return;
      await deleteConsignment(id);
      consignments = consignments.filter(c => String(c.id) !== String(id));
      renderConsignmentsBadge();
      renderConsignmentsList();
      showToast('Consignación eliminada');
    });
  });
}

function getCurrentDraftRecord() {
  return {
    id: document.getElementById('consig-id')?.value.trim() || undefined,
    salon_nombre: document.getElementById('consig-salon')?.value.trim() || 'Salón / Evento',
    fecha_evento: document.getElementById('consig-date')?.value || null,
    contacto: document.getElementById('consig-phone')?.value.trim() || null,
    estado: document.getElementById('consig-status')?.value || 'entregado',
    medio_pago: document.getElementById('consig-payment-method')?.value || null,
    notas: document.getElementById('consig-notes')?.value.trim() || null,
    items: editingItems
  };
}

function syncConsigModalWaButton() {
  const waBtn = document.getElementById('consig-modal-wa-btn');
  const phone = document.getElementById('consig-phone')?.value.replace(/[^0-9]/g, '') || '';
  if (!waBtn) return;
  waBtn.classList.toggle('hidden', phone.length < 6);
}

function renderConsignmentItems() {
  const container = document.getElementById('consig-items-container');
  const totalsEl = document.getElementById('consig-totals-preview');
  if (!container) return;

  const totals = calculateConsignmentTotals(editingItems);

  if (!totals.items.length) {
    container.innerHTML = '<p class="text-xs text-muted text-center py-6 px-4">Todavía no hay productos en esta planilla. Usá el selector de arriba para sumar ítems.</p>';
  } else {
    const desktopRows = totals.items.map((it, idx) => `
      <tr class="hover:bg-surface-warm/40 transition-colors">
        <td class="py-3 px-3.5">
          <p class="font-bold text-sm text-ink leading-snug">${escapeHtml(it.nombre)}</p>
          ${it.sin_devolucion
            ? '<span class="inline-block mt-1 px-2 py-0.5 rounded bg-amber-100 text-amber-950 text-[10px] font-bold">Venta directa</span>'
            : '<span class="inline-block mt-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 text-[10px] font-bold">A consignación</span>'}
        </td>
        <td class="py-3 px-2.5 text-right">
          <input type="number" min="0" step="50" value="${it.precio_unitario}" data-consig-field="precio_unitario" data-idx="${idx}"
            aria-label="Precio unitario de ${escapeHtml(it.nombre)}"
            class="w-24 rounded-xl bg-surface-warm/70 border border-line min-h-10 px-2.5 text-sm font-bold text-ink text-right tabular-nums outline-none focus:bg-white focus:border-stone-400" />
        </td>
        <td class="py-3 px-2.5 text-center">
          <input type="number" min="0" value="${it.entregados}" data-consig-field="entregados" data-idx="${idx}"
            aria-label="Cantidad entregada de ${escapeHtml(it.nombre)}"
            class="w-16 rounded-xl bg-surface-warm/70 border border-line min-h-10 px-2 text-sm font-bold text-ink text-center tabular-nums outline-none focus:bg-white focus:border-stone-400" />
        </td>
        <td class="py-3 px-2.5 text-center">
          ${it.sin_devolucion ? `
            <span class="inline-flex items-center px-2.5 py-1 rounded-lg bg-amber-50 text-amber-900 border border-amber-200 text-xs font-bold">Sin dev.</span>
          ` : `
            <input type="number" min="0" max="${it.entregados}" value="${it.devueltos}" data-consig-field="devueltos" data-idx="${idx}"
              aria-label="Cantidad devuelta cerrada de ${escapeHtml(it.nombre)}"
              class="w-16 rounded-xl bg-amber-50/70 border border-amber-300 min-h-10 px-2 text-sm font-extrabold text-amber-950 text-center tabular-nums outline-none focus:bg-white focus:border-amber-500" />
          `}
        </td>
        <td class="py-3 px-2.5 text-center tabular-nums">
          <span class="inline-flex items-center justify-center min-w-8 px-2 py-1 rounded-lg bg-surface-warm text-sm font-extrabold text-espresso">${it.consumidos}</span>
        </td>
        <td class="py-3 px-3 text-right tabular-nums">
          <span class="text-sm font-extrabold text-espresso">${formatPrice(it.subtotalConsumido)}</span>
        </td>
        <td class="py-3 px-2 text-right">
          <button type="button" data-consig-remove="${idx}" aria-label="Quitar ${escapeHtml(it.nombre)}"
            class="size-10 rounded-xl text-muted hover:text-rose-700 hover:bg-rose-50 inline-flex items-center justify-center cursor-pointer transition-colors">
            ${CONSIG_ICONS.close}
          </button>
        </td>
      </tr>
    `).join('');

    const mobileCards = totals.items.map((it, idx) => `
      <div class="p-3.5 space-y-2.5">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <p class="font-bold text-sm text-ink leading-snug">${escapeHtml(it.nombre)}</p>
            <div class="flex items-center gap-2 flex-wrap mt-1">
              ${it.sin_devolucion
                ? '<span class="px-2 py-0.5 rounded bg-amber-100 text-amber-950 text-[10px] font-bold">Venta directa</span>'
                : '<span class="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 text-[10px] font-bold">A consignación</span>'}
              <span class="text-xs text-muted tabular-nums">Consumió: <strong class="text-ink">${it.consumidos}</strong></span>
            </div>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <span class="text-sm font-extrabold text-espresso tabular-nums">${formatPrice(it.subtotalConsumido)}</span>
            <button type="button" data-consig-remove="${idx}" aria-label="Quitar ${escapeHtml(it.nombre)}"
              class="size-10 rounded-xl text-muted hover:text-rose-700 hover:bg-rose-50 inline-flex items-center justify-center cursor-pointer">
              ${CONSIG_ICONS.close}
            </button>
          </div>
        </div>

        <div class="grid grid-cols-3 gap-2">
          <label class="block">
            <span class="block text-[11px] font-bold text-muted mb-1">Precio ($)</span>
            <input type="number" min="0" step="50" value="${it.precio_unitario}" data-consig-field="precio_unitario" data-idx="${idx}"
              class="w-full rounded-xl bg-surface-warm/70 border border-line min-h-11 px-2 text-[1rem] font-bold text-ink text-right tabular-nums" />
          </label>
          <label class="block">
            <span class="block text-[11px] font-bold text-muted mb-1">Se llevó</span>
            <input type="number" min="0" value="${it.entregados}" data-consig-field="entregados" data-idx="${idx}"
              class="w-full rounded-xl bg-surface-warm/70 border border-line min-h-11 px-2 text-[1rem] font-bold text-ink text-center tabular-nums" />
          </label>
          ${it.sin_devolucion ? `
            <div>
              <span class="block text-[11px] font-bold text-muted mb-1">Volvió</span>
              <div class="min-h-11 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-xs font-bold text-amber-900">Sin dev.</div>
            </div>
          ` : `
            <label class="block">
              <span class="block text-[11px] font-bold text-amber-900 mb-1">Volvió</span>
              <input type="number" min="0" max="${it.entregados}" value="${it.devueltos}" data-consig-field="devueltos" data-idx="${idx}"
                class="w-full rounded-xl bg-amber-50/70 border border-amber-300 min-h-11 px-2 text-[1rem] font-extrabold text-amber-950 text-center tabular-nums" />
            </label>
          `}
        </div>
      </div>
    `).join('');

    container.innerHTML = `
      <div class="sm:hidden divide-y divide-line">${mobileCards}</div>
      <div class="hidden sm:block overflow-x-auto">
        <table class="w-full text-left border-collapse">
          <thead>
            <tr class="border-b border-line bg-surface-warm/80 text-[11px] font-extrabold uppercase tracking-wider text-tan-ink">
              <th class="py-2.5 px-3.5">Producto</th>
              <th class="py-2.5 px-2.5 text-right">Precio ($)</th>
              <th class="py-2.5 px-2.5 text-center">Se llevó</th>
              <th class="py-2.5 px-2.5 text-center">Volvió cerrado</th>
              <th class="py-2.5 px-2.5 text-center">Consumió</th>
              <th class="py-2.5 px-3 text-right">A cobrar</th>
              <th class="py-2.5 px-2 w-10"><span class="sr-only">Quitar</span></th>
            </tr>
          </thead>
          <tbody class="divide-y divide-line">
            ${desktopRows}
          </tbody>
        </table>
      </div>
    `;

    container.querySelectorAll('[data-consig-field]').forEach(inp => {
      inp.addEventListener('change', (e) => {
        const idx = parseInt(e.target.getAttribute('data-idx'), 10);
        const field = e.target.getAttribute('data-consig-field');
        const val = Math.max(0, Number(e.target.value) || 0);
        if (editingItems[idx]) {
          editingItems[idx][field] = val;
          if (field === 'entregados' && Number(editingItems[idx].devueltos || 0) > val) {
            editingItems[idx].devueltos = val;
          }
          if (field === 'devueltos') {
            editingItems[idx].devueltos = Math.min(Number(editingItems[idx].entregados || 0), val);
          }
          renderConsignmentItems();
        }
      });
    });

    container.querySelectorAll('[data-consig-remove]').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.getAttribute('data-consig-remove'), 10);
        editingItems.splice(idx, 1);
        renderConsignmentItems();
      });
    });
  }

  if (totalsEl) {
    const devueltoMonto = Math.max(0, totals.totalEstimado - totals.totalConsumido);
    totalsEl.innerHTML = `
      <div>
        <span class="block text-[11px] font-bold text-muted">Se llevó</span>
        <span class="text-sm sm:text-base font-extrabold text-ink">${formatPrice(totals.totalEstimado)}</span>
      </div>
      <div>
        <span class="block text-[11px] font-bold text-muted">Volvió cerrado</span>
        <span class="text-sm sm:text-base font-extrabold text-stone-700">${totals.totalUnidadesDevueltas} un. (−${formatPrice(devueltoMonto)})</span>
      </div>
      <div>
        <span class="block text-[11px] font-bold text-emerald-800">Total a cobrar</span>
        <span class="font-display text-xl sm:text-2xl font-extrabold text-emerald-800">${formatPrice(totals.totalConsumido)}</span>
      </div>
    `;
  }
}

function openConsignmentModal(record = null) {
  const modal = document.getElementById('consignment-modal');
  if (!modal) return;

  refreshConsignmentProducts(catalogProducts);
  editingLiquidadoAt = record?.liquidado_at || null;
  document.getElementById('consig-id').value = record?.id || '';
  document.getElementById('consig-salon').value = record?.salon_nombre || '';
  document.getElementById('consig-date').value = record?.fecha_evento || '';
  document.getElementById('consig-phone').value = record?.contacto || '';
  document.getElementById('consig-status').value = record?.estado || 'entregado';
  const paySelect = document.getElementById('consig-payment-method');
  if (paySelect) {
    paySelect.value = normalizePaymentMethod(record?.medio_pago, record?.notas) || '';
  }
  document.getElementById('consig-notes').value = record?.notas || '';
  document.getElementById('consig-modal-title').textContent = record ? 'Liquidar / Editar Consignación' : 'Nueva Consignación para Salón';

  editingItems = Array.isArray(record?.items)
    ? record.items.map(it => ({ ...it }))
    : [];
  renderConsignmentItems();
  syncConsigModalWaButton();
  modal.showModal();
}

/**
 * Converts a salon order from `/admin` Pedidos into a consignment record,
 * deduplicating by `[Pedido #...]` reference tag.
 *
 * @param {object} order
 * @param {{ openModal?: boolean }} [options]
 */
export async function createConsignmentFromOrder(order, { openModal = true } = {}) {
  if (!order) return { success: false };

  if (!consignments.length) {
    const { consignments: loaded } = await fetchConsignments();
    consignments = loaded || [];
  }

  const refTag = getOrderReferenceTag(order.id);
  const existing = refTag
    ? consignments.find(c => String(c.notas || '').includes(refTag))
    : null;

  if (existing) {
    if (openModal) openConsignmentModal(existing);
    return { success: true, alreadyExists: true, data: existing };
  }

  const draft = buildConsignmentFromOrder(order);
  const res = await saveConsignment(draft);
  if (res.data) {
    await syncLinkedOrderStatus(res.data);
  }
  await loadConsignments();

  if (openModal && res.data) {
    const saved = consignments.find(c => String(c.id) === String(res.data.id)) || res.data;
    openConsignmentModal(saved);
  }

  return {
    success: true,
    alreadyExists: false,
    data: res.data,
    localFallback: res.localFallback
  };
}

/**
 * Syncs an existing consignment when its linked salon order changes to `entregado` or `cancelado`.
 * @param {object} order
 * @param {string} nextOrderStatus
 * @returns {Promise<{ created?: boolean, updated?: boolean }>}
 */
export async function syncConsignmentStatusFromOrder(order, nextOrderStatus) {
  if (!order) return { created: false, updated: false };

  if (!consignments.length) {
    const { consignments: loaded } = await fetchConsignments();
    consignments = loaded || [];
  }

  const existing = findConsignmentForOrder(order.id);
  if (nextOrderStatus === 'entregado') {
    if (!existing) {
      const res = await createConsignmentFromOrder(order, { openModal: false });
      return { created: Boolean(res.success && !res.alreadyExists), updated: false };
    }
    if (existing.estado === 'pendiente') {
      await saveConsignment({ ...existing, estado: 'entregado' });
      await loadConsignments();
      return { created: false, updated: true };
    }
  } else if (
    nextOrderStatus === 'cancelado'
    && existing
    && (existing.estado === 'pendiente' || existing.estado === 'entregado')
  ) {
    await saveConsignment({ ...existing, estado: 'cancelado' });
    await loadConsignments();
    return { created: false, updated: true };
  }

  return { created: false, updated: false };
}

export function initAdminConsignments(options = {}) {
  onLinkedOrderSync = typeof options.onLinkedOrderUpdated === 'function'
    ? options.onLinkedOrderUpdated
    : null;
  const modal = document.getElementById('consignment-modal');
  const form = document.getElementById('consignment-form');

  document.getElementById('add-consignment-btn')?.addEventListener('click', () => openConsignmentModal());
  document.getElementById('cancel-consig-btn')?.addEventListener('click', () => modal?.close());
  document.getElementById('consig-phone')?.addEventListener('input', syncConsigModalWaButton);

  document.getElementById('consig-modal-copy-btn')?.addEventListener('click', async () => {
    const summary = buildConsignmentSummaryText(getCurrentDraftRecord());
    try {
      await navigator.clipboard.writeText(summary);
      showToast('Liquidación copiada para pegar en WhatsApp');
    } catch {
      showToast('No se pudo copiar automáticamente', true);
    }
  });

  document.getElementById('consig-modal-wa-btn')?.addEventListener('click', () => {
    const draft = getCurrentDraftRecord();
    if (!draft.contacto) return;
    openUrlSafe(buildWhatsAppUrl(draft.contacto, buildConsignmentSummaryText(draft)));
  });

  document.getElementById('consig-add-prod-btn')?.addEventListener('click', () => {
    const select = document.getElementById('consig-prod-select');
    const prod = catalogProducts.find(p => String(p.id) === String(select?.value));
    if (!prod) return;

    const existing = editingItems.find(it => String(it.id) === String(prod.id));
    if (existing) {
      existing.entregados = Number(existing.entregados || 0) + 1;
    } else {
      editingItems.push({
        id: prod.id,
        nombre: prod.nombre,
        unidad: prod.unidad || 'c/u',
        precio_unitario: getEventProductPrice(prod),
        entregados: 1,
        devueltos: 0,
        sin_devolucion: prod.salon_modalidad === 'directa',
        salon_modalidad: prod.salon_modalidad || 'consignacion'
      });
    }
    renderConsignmentItems();
  });

  if (form && modal) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const salon = document.getElementById('consig-salon').value.trim();
      if (!salon) {
        showToast('Ingresá el nombre del salón o evento', true);
        return;
      }

      const saveBtn = document.getElementById('save-consig-btn');
      saveBtn.disabled = true;
      saveBtn.textContent = 'Guardando...';

      const nextStatus = document.getElementById('consig-status').value || 'entregado';
      const res = await saveConsignment({
        id: document.getElementById('consig-id').value.trim() || undefined,
        salon_nombre: salon,
        fecha_evento: document.getElementById('consig-date').value || null,
        contacto: document.getElementById('consig-phone').value.trim() || null,
        estado: nextStatus,
        medio_pago: document.getElementById('consig-payment-method')?.value || null,
        liquidado_at: nextStatus === 'liquidado' ? editingLiquidadoAt : null,
        notas: document.getElementById('consig-notes').value.trim() || null,
        items: editingItems
      });

      saveBtn.disabled = false;
      saveBtn.textContent = 'Guardar liquidación';
      modal.close();
      let linkedOrderUpdated = false;
      if (res.data) {
        linkedOrderUpdated = await syncLinkedOrderStatus(res.data);
      }
      if (res.legacySchemaFallback) {
        showToast('Consignación guardada (ejecutá migracion_contabilidad.sql para guardar medio de pago y fecha en la nube)');
      } else if (linkedOrderUpdated) {
        showToast('Consignación guardada · Estado del pedido actualizado');
      } else {
        showToast(res.localFallback ? 'Consignación guardada localmente' : 'Consignación guardada');
      }
      loadConsignments();
    });
  }
}
