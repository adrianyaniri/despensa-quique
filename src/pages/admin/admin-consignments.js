import {
  fetchConsignments,
  saveConsignment,
  deleteConsignment,
  calculateConsignmentTotals,
  buildConsignmentSummaryText,
  buildConsignmentFromOrder,
  getOrderReferenceTag
} from '../../services/consignments.service.js';
import { getEventProductPrice } from '../../services/products.service.js';
import { buildWhatsAppUrl, openUrlSafe } from '../../utils/phone.js';
import { formatPrice } from '../../utils/formatters.js';
import { escapeHtml } from '../../utils/html.js';
import { showToast } from '../../components/toast.js';

let consignments = [];
let catalogProducts = [];
let editingItems = [];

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

function renderConsignmentsBadge() {
  const openCount = consignments.filter(c => c.estado === 'pendiente' || c.estado === 'entregado').length;
  const badge = document.getElementById('tab-badge-consignments');
  if (badge) badge.textContent = openCount;
}

function renderConsignmentsList() {
  const listEl = document.getElementById('consignments-list');
  if (!listEl) return;

  if (!consignments.length) {
    listEl.innerHTML = `
      <div class="p-10 text-center text-xs text-muted space-y-1">
        <p class="text-2xl">🎉</p>
        <p class="font-bold text-stone-700 text-sm">No hay entregas a consignación registradas</p>
        <p>Registrá una salida para un salón, cargá lo devuelto después del evento y liquidá automático.</p>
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

    return `
      <div class="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-stone-50/70 transition-colors">
        <div class="min-w-0 flex-1 space-y-1">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="font-extrabold text-sm text-ink">${escapeHtml(c.salon_nombre)}</span>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${st.cls}">${st.label}</span>
            ${c.fecha_evento ? `<span class="text-[11px] text-muted">📅 ${escapeHtml(c.fecha_evento)}</span>` : ''}
          </div>
          <p class="text-xs text-stone-700">
            ${totals.items.length} ítem(s) · Entregados: ${totals.totalUnidadesEntregadas} un. · Devueltos: ${totals.totalUnidadesDevueltas} un.
          </p>
          <p class="text-[11px] text-muted tabular-nums">
            Estimado entregado: ${formatPrice(totals.totalEstimado)} · <strong class="text-espresso">A cobrar consumido: ${formatPrice(totals.totalConsumido)}</strong>
          </p>
        </div>

        <div class="flex items-center gap-1.5 flex-wrap shrink-0 self-end sm:self-center">
          <button type="button" data-edit-consig="${safeId}"
            class="rounded-xl border border-line bg-white hover:bg-stone-100 px-3 min-h-10 text-xs font-bold text-espresso cursor-pointer">
            ⚖️ Liquidar / Editar
          </button>
          <button type="button" data-copy-consig="${safeId}"
            class="rounded-xl border border-line bg-white hover:bg-stone-100 px-3 min-h-10 text-xs font-bold text-stone-700 cursor-pointer">
            📋 Copiar
          </button>
          ${c.contacto ? `
            <button type="button" data-wa-consig="${safeId}"
              class="rounded-xl bg-wa hover:bg-wa-hover text-white px-3 min-h-10 text-xs font-bold cursor-pointer">
              ✆ Enviar
            </button>
          ` : ''}
          <button type="button" data-del-consig="${safeId}" aria-label="Eliminar consignación"
            class="size-10 rounded-xl bg-stone-100 hover:bg-rose-100 text-stone-600 hover:text-rose-700 text-xs font-bold flex items-center justify-center cursor-pointer">
            🗑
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

function renderConsignmentItems() {
  const container = document.getElementById('consig-items-container');
  const totalsEl = document.getElementById('consig-totals-preview');
  if (!container) return;

  const totals = calculateConsignmentTotals(editingItems);

  if (!totals.items.length) {
    container.innerHTML = '<p class="text-xs text-muted text-center py-4">Agregá productos desde el selector superior para armar la entrega.</p>';
  } else {
    container.innerHTML = totals.items.map((it, idx) => `
      <div class="py-2.5 border-b border-line last:border-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
        <div class="min-w-0 flex-1">
          <p class="font-bold text-ink truncate">
            ${escapeHtml(it.nombre)}
            ${it.sin_devolucion ? '<span class="ml-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-950 text-[10px] font-bold">Venta directa</span>' : ''}
          </p>
          <p class="text-[11px] text-muted tabular-nums">
            Consumidos: <strong>${it.consumidos}</strong> · Subtotal: <strong class="text-espresso">${formatPrice(it.subtotalConsumido)}</strong>
          </p>
        </div>
        <div class="flex items-center gap-2 shrink-0 flex-wrap">
          <label class="text-[10px] font-bold text-stone-600">
            Precio
            <input type="number" min="0" step="50" value="${it.precio_unitario}" data-consig-field="precio_unitario" data-idx="${idx}"
              class="w-20 ml-1 rounded-lg bg-stone-100 px-2 py-1 text-xs font-bold text-right" />
          </label>
          <label class="text-[10px] font-bold text-stone-600">
            Entr.
            <input type="number" min="0" value="${it.entregados}" data-consig-field="entregados" data-idx="${idx}"
              class="w-14 ml-1 rounded-lg bg-stone-100 px-2 py-1 text-xs font-bold text-center" />
          </label>
          ${it.sin_devolucion ? `
            <span class="px-2 py-1 rounded-lg bg-amber-50 text-amber-900 border border-amber-200 text-[10px] font-bold">Sin dev.</span>
          ` : `
            <label class="text-[10px] font-bold text-stone-600">
              Dev.
              <input type="number" min="0" max="${it.entregados}" value="${it.devueltos}" data-consig-field="devueltos" data-idx="${idx}"
                class="w-14 ml-1 rounded-lg bg-stone-100 px-2 py-1 text-xs font-bold text-center" />
            </label>
          `}
          <button type="button" data-consig-remove="${idx}" aria-label="Quitar ítem"
            class="size-8 rounded-lg text-stone-500 hover:text-rose-700 hover:bg-rose-50 font-bold cursor-pointer">✕</button>
        </div>
      </div>
    `).join('');

    container.querySelectorAll('[data-consig-field]').forEach(inp => {
      inp.addEventListener('change', (e) => {
        const idx = parseInt(e.target.getAttribute('data-idx'), 10);
        const field = e.target.getAttribute('data-consig-field');
        const val = Math.max(0, Number(e.target.value) || 0);
        if (editingItems[idx]) {
          editingItems[idx][field] = val;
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
    totalsEl.innerHTML = `Entregado: <strong>${formatPrice(totals.totalEstimado)}</strong> · Consumido a cobrar: <strong class="text-emerald-700">${formatPrice(totals.totalConsumido)}</strong>`;
  }
}

function openConsignmentModal(record = null) {
  const modal = document.getElementById('consignment-modal');
  if (!modal) return;

  refreshConsignmentProducts(catalogProducts);
  document.getElementById('consig-id').value = record?.id || '';
  document.getElementById('consig-salon').value = record?.salon_nombre || '';
  document.getElementById('consig-date').value = record?.fecha_evento || '';
  document.getElementById('consig-phone').value = record?.contacto || '';
  document.getElementById('consig-status').value = record?.estado || 'entregado';
  document.getElementById('consig-notes').value = record?.notas || '';
  document.getElementById('consig-modal-title').textContent = record ? 'Liquidar / Editar Consignación' : 'Nueva Consignación para Salón';

  editingItems = Array.isArray(record?.items)
    ? record.items.map(it => ({ ...it }))
    : [];
  renderConsignmentItems();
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

export function initAdminConsignments() {
  const modal = document.getElementById('consignment-modal');
  const form = document.getElementById('consignment-form');

  document.getElementById('add-consignment-btn')?.addEventListener('click', () => openConsignmentModal());
  document.getElementById('cancel-consig-btn')?.addEventListener('click', () => modal?.close());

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

      const res = await saveConsignment({
        id: document.getElementById('consig-id').value.trim() || undefined,
        salon_nombre: salon,
        fecha_evento: document.getElementById('consig-date').value || null,
        contacto: document.getElementById('consig-phone').value.trim() || null,
        estado: document.getElementById('consig-status').value || 'entregado',
        notas: document.getElementById('consig-notes').value.trim() || null,
        items: editingItems
      });

      saveBtn.disabled = false;
      saveBtn.textContent = 'Guardar Consignación';
      modal.close();
      showToast(res.localFallback ? 'Consignación guardada localmente' : 'Consignación guardada');
      loadConsignments();
    });
  }
}
