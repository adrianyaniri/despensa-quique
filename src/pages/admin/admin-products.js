import {
  fetchProducts,
  saveProduct,
  toggleProductAvailability,
  toggleProductStoreVisibility,
  updateProductSalonMode,
  normalizeSalonMode,
  deleteProduct as apiDeleteProduct
} from '../../services/products.service.js';
import { fetchProductsAdminMeta, saveProductAdminMeta } from '../../services/products-admin.service.js';
import { fetchCategories } from '../../services/categories.service.js';
import { loadAdminCategories } from './admin-categories.js';
import { refreshComboProducts } from './admin-offers.js';
import { refreshConsignmentProducts } from './admin-consignments.js';
import { sbClient } from '../../supabase.js';
import { showToast } from '../../components/toast.js';
import { escapeHtml } from '../../utils/html.js';
import { applyBulkPercentage, calculateMarginInfo, parseSpreadsheetRowsToProducts } from '../../utils/pricing.js';
import { updateCatalogKpi } from './admin-accounting.js';

let products = [];
let adminMetaMap = {};
let categoriesList = [];
let activeAdminCat = 'Todos';
let activeStatusFilter = 'todos';
let adminQuery = '';
let catSearchQuery = '';
let catPickerOpen = false;
let currentPage = 1;
let pageSize = 15;
let sortField = 'nombre';
let sortDirection = 'asc';
let pendingImportPlan = null;

export function getLoadedProducts() {
  return products;
}

export async function loadProducts() {
  const table = document.getElementById('products-table');
  if (table) {
    table.innerHTML = '<div class="p-10 text-center text-xs text-muted">Cargando inventario maestro...</div>';
  }

  const [prodsData, catsData, metaData] = await Promise.all([
    fetchProducts(),
    fetchCategories(),
    fetchProductsAdminMeta()
  ]);

  products = prodsData;
  categoriesList = catsData;
  adminMetaMap = metaData || {};

  renderStats();
  renderCategoriesFilters();
  renderStatusFilters();
  populateCategorySelect();
  renderProducts();

  loadAdminCategories(products);
  refreshComboProducts();
  refreshConsignmentProducts(products);
}

function normalizeFilterText(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function getStatusFilterMeta() {
  return [
    { key: 'todos', label: 'Todos los estados', shortLabel: 'Todos', count: products.length },
    { key: 'stock', label: 'En stock', shortLabel: 'En stock', count: products.filter(p => p.disponible !== false).length },
    { key: 'agotados', label: 'Agotados', shortLabel: 'Agotados', count: products.filter(p => p.disponible === false).length },
    { key: 'ocultos_tienda', label: 'Ocultos de tienda', shortLabel: 'Ocultos tienda', count: products.filter(p => p.visible_tienda === false).length },
    { key: 'salones_consig', label: 'Salones: Consignación', shortLabel: 'Salones: Consig.', count: products.filter(p => p.salon_modalidad === 'consignacion').length },
    { key: 'salones_directa', label: 'Salones: Venta directa', shortLabel: 'Salones: Directa', count: products.filter(p => p.salon_modalidad === 'directa').length }
  ];
}

function renderStats() {
  const total = products.length;
  const active = products.filter(p => p.disponible !== false).length;
  const badgeProd = document.getElementById('tab-badge-products');

  updateCatalogKpi({ activeProducts: active, totalProducts: total });
  if (badgeProd) badgeProd.textContent = total;
}

function renderStatusFilters() {
  const select = document.getElementById('admin-status-select');
  if (!select) return;

  const filters = getStatusFilterMeta();
  select.innerHTML = filters.map(f => {
    const labelText = f.key === 'todos' ? f.label : `${f.label} (${f.count})`;
    return `<option value="${escapeHtml(f.key)}">${escapeHtml(labelText)}</option>`;
  }).join('');

  select.value = filters.some(f => f.key === activeStatusFilter) ? activeStatusFilter : 'todos';

  if (activeStatusFilter !== 'todos') {
    select.classList.add('border-espresso/40', 'bg-surface-warm/40');
    select.classList.remove('border-line', 'bg-white');
  } else {
    select.classList.remove('border-espresso/40', 'bg-surface-warm/40');
    select.classList.add('border-line', 'bg-white');
  }
}

function setCatPickerOpen(open) {
  catPickerOpen = Boolean(open);
  const panel = document.getElementById('admin-cat-panel');
  const trigger = document.getElementById('admin-cat-trigger');
  const chevron = document.getElementById('admin-cat-chevron');
  const searchInput = document.getElementById('admin-cat-search');

  if (panel) panel.classList.toggle('hidden', !catPickerOpen);
  if (trigger) trigger.setAttribute('aria-expanded', catPickerOpen ? 'true' : 'false');
  if (chevron) chevron.classList.toggle('rotate-180', catPickerOpen);

  if (catPickerOpen) {
    catSearchQuery = '';
    if (searchInput) searchInput.value = '';
    renderCategoriesFilters();
    if (searchInput) {
      setTimeout(() => searchInput.focus(), 0);
    }
  }
}

function updateCategoryTriggerUI(categoryCounts) {
  const labelEl = document.getElementById('admin-cat-trigger-label');
  const countEl = document.getElementById('admin-cat-trigger-count');
  const trigger = document.getElementById('admin-cat-trigger');

  if (labelEl) {
    labelEl.textContent = activeAdminCat === 'Todos' ? 'Todas las categorías' : activeAdminCat;
  }
  if (countEl) {
    countEl.textContent = activeAdminCat === 'Todos'
      ? String(products.length)
      : String(categoryCounts.get(activeAdminCat) || 0);
  }
  if (trigger) {
    if (activeAdminCat !== 'Todos') {
      trigger.classList.add('border-espresso/40', 'bg-surface-warm/50');
      trigger.classList.remove('border-line', 'bg-white');
    } else {
      trigger.classList.remove('border-espresso/40', 'bg-surface-warm/50');
      trigger.classList.add('border-line', 'bg-white');
    }
  }
}

function renderCategoriesFilters() {
  const catBox = document.getElementById('admin-categories');
  const categoryCounts = new Map();
  for (const p of products) {
    if (!p.categoria) continue;
    categoryCounts.set(p.categoria, (categoryCounts.get(p.categoria) || 0) + 1);
  }

  const allCategoryNames = [
    ...new Set([
      ...categoriesList.map(c => c.nombre).filter(Boolean),
      ...categoryCounts.keys()
    ])
  ].sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }));

  if (activeAdminCat !== 'Todos' && !allCategoryNames.includes(activeAdminCat)) {
    activeAdminCat = 'Todos';
  }

  updateCategoryTriggerUI(categoryCounts);
  if (!catBox) return;

  const q = normalizeFilterText(catSearchQuery);
  const options = [];

  if (!q || normalizeFilterText('Todas las categorías').includes(q)) {
    options.push({ key: 'Todos', label: 'Todas las categorías', count: products.length });
  }

  for (const name of allCategoryNames) {
    if (!q || normalizeFilterText(name).includes(q)) {
      options.push({ key: name, label: name, count: categoryCounts.get(name) || 0 });
    }
  }

  if (!options.length) {
    catBox.innerHTML = `<div class="px-3 py-6 text-center text-xs text-muted">No hay categorías para "${escapeHtml(catSearchQuery)}"</div>`;
    return;
  }

  catBox.innerHTML = options.map(opt => {
    const selected = opt.key === activeAdminCat;
    const safeKey = escapeHtml(opt.key);
    const safeLabel = escapeHtml(opt.label);
    return `
      <button type="button" role="option" aria-selected="${selected ? 'true' : 'false'}" data-cat="${safeKey}"
        class="admin-cat-btn w-full min-h-10 px-3 py-2 rounded-xl text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
          selected
            ? 'bg-espresso text-white font-bold'
            : 'text-ink hover:bg-surface-warm font-medium'
        }">
        <span class="truncate">${safeLabel}</span>
        <span class="inline-flex items-center gap-1.5 shrink-0">
          <span class="tabular-nums text-[11px] ${selected ? 'text-tan' : 'text-muted'}">${opt.count}</span>
          ${selected ? `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>` : ''}
        </span>
      </button>
    `;
  }).join('');

  catBox.querySelectorAll('.admin-cat-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      activeAdminCat = btn.getAttribute('data-cat') || 'Todos';
      currentPage = 1;
      setCatPickerOpen(false);
      renderCategoriesFilters();
      renderProducts();
    });
  });
}

function resetAllProductFilters() {
  activeAdminCat = 'Todos';
  activeStatusFilter = 'todos';
  adminQuery = '';
  const searchInput = document.getElementById('admin-search');
  if (searchInput) searchInput.value = '';
  const searchClear = document.getElementById('admin-search-clear');
  if (searchClear) searchClear.classList.add('hidden');
  currentPage = 1;
  renderCategoriesFilters();
  renderStatusFilters();
  renderProducts();
}

function renderActiveFilterChips(filteredCount) {
  const countBadge = document.getElementById('products-count-badge');
  const chipsBox = document.getElementById('admin-active-filters');
  const hasFilters = activeAdminCat !== 'Todos' || activeStatusFilter !== 'todos' || Boolean(adminQuery);

  if (countBadge) {
    countBadge.textContent = hasFilters
      ? `Mostrando ${filteredCount} de ${products.length} productos`
      : `${products.length} productos`;
  }

  if (!chipsBox) return;
  if (!hasFilters) {
    chipsBox.innerHTML = '';
    return;
  }

  const chips = [];
  if (activeAdminCat !== 'Todos') {
    chips.push({ type: 'cat', text: `Categoría: ${activeAdminCat}` });
  }
  if (activeStatusFilter !== 'todos') {
    const meta = getStatusFilterMeta().find(f => f.key === activeStatusFilter);
    chips.push({ type: 'status', text: `Estado: ${meta ? meta.shortLabel : activeStatusFilter}` });
  }
  if (adminQuery) {
    chips.push({ type: 'query', text: `Búsqueda: "${adminQuery}"` });
  }

  chipsBox.innerHTML = chips.map(c => `
    <button type="button" data-clear-filter="${c.type}"
      class="inline-flex items-center gap-1.5 min-h-7 px-2.5 py-1 rounded-full bg-white border border-line hover:border-stone-400 text-[11px] font-semibold text-espresso transition-colors cursor-pointer">
      <span>${escapeHtml(c.text)}</span>
      <svg class="w-3 h-3 text-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
        <path d="M18 6 6 18M6 6l12 12" />
      </svg>
    </button>
  `).join('') + `
    <button type="button" data-clear-filter="all"
      class="min-h-7 px-2 py-1 text-[11px] font-bold text-brick hover:underline cursor-pointer">
      Limpiar filtros
    </button>
  `;

  chipsBox.querySelectorAll('[data-clear-filter]').forEach(btn => {
    btn.addEventListener('click', () => {
      const type = btn.getAttribute('data-clear-filter');
      if (type === 'all') {
        resetAllProductFilters();
        return;
      }
      if (type === 'cat') activeAdminCat = 'Todos';
      if (type === 'status') activeStatusFilter = 'todos';
      if (type === 'query') {
        adminQuery = '';
        const searchInput = document.getElementById('admin-search');
        if (searchInput) searchInput.value = '';
        const searchClear = document.getElementById('admin-search-clear');
        if (searchClear) searchClear.classList.add('hidden');
      }
      currentPage = 1;
      renderCategoriesFilters();
      renderStatusFilters();
      renderProducts();
    });
  });
}

function populateCategorySelect() {
  const select = document.getElementById('prod-category');
  if (select) {
    select.innerHTML = categoriesList.map(c => {
      const safeName = escapeHtml(c.nombre);
      return `<option value="${safeName}">${safeName}</option>`;
    }).join('');
  }

  const bulkCatSelect = document.getElementById('bulk-scope-cat');
  if (bulkCatSelect) {
    const names = ['Todos', ...new Set(categoriesList.map(c => c.nombre).filter(Boolean))];
    bulkCatSelect.innerHTML = names.map(c => {
      const safe = escapeHtml(c);
      return `<option value="${safe}">${c === 'Todos' ? 'Todo el catálogo' : safe}</option>`;
    }).join('');
  }
}

function getFilteredProducts() {
  return products.filter(p => {
    const matchesCat = activeAdminCat === 'Todos' || p.categoria === activeAdminCat;
    if (!matchesCat) return false;

    if (activeStatusFilter === 'stock' && p.disponible === false) return false;
    if (activeStatusFilter === 'agotados' && p.disponible !== false) return false;
    if (activeStatusFilter === 'ocultos_tienda' && p.visible_tienda !== false) return false;
    if (activeStatusFilter === 'salones_consig' && p.salon_modalidad !== 'consignacion') return false;
    if (activeStatusFilter === 'salones_directa' && p.salon_modalidad !== 'directa') return false;

    const query = adminQuery.toLowerCase();
    if (!query) return true;
    const meta = adminMetaMap[p.id];
    return (
      (p.nombre || '').toLowerCase() + ' ' +
      (p.descripcion || '').toLowerCase() + ' ' +
      (p.categoria || '').toLowerCase() + ' ' +
      (meta?.proveedor || '').toLowerCase()
    ).includes(query);
  });
}

function renderProducts() {
  const tableContainer = document.getElementById('products-table');
  const paginationContainer = document.getElementById('products-pagination');
  if (!tableContainer) return;

  const filtered = getFilteredProducts();
  renderActiveFilterChips(filtered.length);

  filtered.sort((a, b) => {
    if (sortField === 'nombre') {
      const comp = (a.nombre || '').localeCompare(b.nombre || '', 'es', { sensitivity: 'base' });
      return sortDirection === 'asc' ? comp : -comp;
    }
    if (sortField === 'precio') {
      const comp = (Number(a.precio) || 0) - (Number(b.precio) || 0);
      return sortDirection === 'asc' ? comp : -comp;
    }
    return 0;
  });

  if (!filtered.length) {
    const hasFilters = activeAdminCat !== 'Todos' || activeStatusFilter !== 'todos' || Boolean(adminQuery);
    tableContainer.innerHTML = `
      <div class="py-12 px-4 text-center text-xs text-muted space-y-2">
        <div class="w-10 h-10 rounded-full bg-surface-warm text-muted mx-auto flex items-center justify-center">
          <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
            <path d="m3.3 7 8.7 5 8.7-5M12 22V12" />
          </svg>
        </div>
        <p class="font-bold text-espresso text-sm">No se encontraron productos coincidentes</p>
        <p>Probá cambiando el filtro o limpiando la búsqueda.</p>
        ${hasFilters ? '<button type="button" data-reset-filters class="mt-1 min-h-10 rounded-xl bg-white border border-line hover:bg-surface-warm px-3.5 text-xs font-bold text-espresso cursor-pointer">Limpiar filtros</button>' : ''}
      </div>`;
    tableContainer.querySelector('[data-reset-filters]')?.addEventListener('click', resetAllProductFilters);
    if (paginationContainer) paginationContainer.innerHTML = '';
    return;
  }

  const totalItems = filtered.length;
  const totalPages = Math.ceil(totalItems / pageSize) || 1;
  if (currentPage > totalPages) currentPage = totalPages;
  if (currentPage < 1) currentPage = 1;

  const startIndex = (currentPage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, totalItems);
  const currentItems = filtered.slice(startIndex, endIndex);

  const arrowNombre = sortField === 'nombre' ? (sortDirection === 'asc' ? '▲ A-Z' : '▼ Z-A') : '⇅';
  const arrowPrecio = sortField === 'precio' ? (sortDirection === 'asc' ? '▲ Menor' : '▼ Mayor') : '⇅';

  const getSalonSelectClass = (mode) => {
    if (mode === 'consignacion') return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    if (mode === 'directa') return 'bg-amber-50 text-amber-900 border-amber-200';
    return 'bg-stone-100 text-stone-500 border-line';
  };

  const desktopRows = currentItems.map(p => {
    const isAvailable = p.disponible !== false;
    const isStoreVisible = p.visible_tienda !== false;
    const salonMode = normalizeSalonMode(p.salon_modalidad, p.apto_consignacion === true, p.categoria);
    const safeId = escapeHtml(p.id);
    const safeName = escapeHtml(p.nombre);
    const safeCat = escapeHtml(p.categoria);
    const safeDesc = escapeHtml(p.descripcion);
    const hasEventPrice = p.precio_consignacion != null && Number(p.precio_consignacion) > 0;
    const meta = adminMetaMap[p.id];
    const margin = calculateMarginInfo(p.precio, meta?.costo);

    return `
      <tr class="hover:bg-stone-50/80 transition-colors">
        <td class="py-3 px-4">
          <div class="space-y-0.5">
            <div class="flex items-center gap-1.5 flex-wrap">
              <p class="font-bold text-ink text-sm leading-snug">${safeName}</p>
              <span class="inline-block px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-stone-100 text-stone-700 border border-stone-200">
                ${safeCat}
              </span>
              ${p.unidad === 'kg' ? '<span class="inline-block px-1.5 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider bg-amber-100 text-amber-900 border border-amber-200">⚖️ /kg</span>' : ''}
              ${hasEventPrice ? `<span class="inline-block px-1.5 py-0.5 rounded-md text-[9px] font-bold bg-tan-light text-espresso border border-tan/50">Salón: $${Number(p.precio_consignacion).toLocaleString('es-AR')}</span>` : ''}
              ${margin ? `<span class="inline-block px-1.5 py-0.5 rounded-md text-[9px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">Margen ${margin.marginPct}%</span>` : ''}
            </div>
            ${safeDesc ? `<p class="text-[11px] text-muted line-clamp-1">${safeDesc}</p>` : ''}
            ${meta?.proveedor ? `<p class="text-[10px] text-muted">Prov: ${escapeHtml(meta.proveedor)}${meta.es_consignacion_proveedor ? ' (Consig. prov.)' : ''}</p>` : ''}
          </div>
        </td>

        <td class="py-3 px-3 text-right">
          <div class="inline-flex items-center gap-1 justify-end">
            <span class="text-xs font-bold text-stone-400">$</span>
            <input type="number" step="50" min="0" value="${Number(p.precio) || 0}"
              data-id="${safeId}" aria-label="Precio de ${safeName}"
              class="price-input w-20 rounded-xl bg-stone-100 hover:bg-stone-200/60 focus:bg-white border border-stone-200 px-2 py-1.5 text-xs font-black text-ink outline-none focus:border-stone-400 text-right transition-all" />
            ${p.unidad === 'kg' ? '<span class="text-[10px] font-bold text-stone-500">/kg</span>' : ''}
          </div>
        </td>

        <td class="py-3 px-3 text-center">
          <label class="inline-flex items-center gap-1.5 cursor-pointer select-none" title="Si está agotado, no se muestra en ninguna página pública">
            <input type="checkbox" ${isAvailable ? 'checked' : ''} data-id="${safeId}" class="stock-toggle sr-only peer">
            <div class="w-8 h-4.5 bg-stone-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-stone-300 after:border after:rounded-full after:h-3.5 after:w-3.5 after:transition-all peer-checked:bg-emerald-500 relative"></div>
            <span class="text-[11px] font-semibold w-14 text-left ${isAvailable ? 'text-emerald-700' : 'text-stone-400'}">
              ${isAvailable ? 'Stock' : 'Agotado'}
            </span>
          </label>
        </td>

        <td class="py-3 px-3 text-center">
          <label class="inline-flex items-center gap-1.5 cursor-pointer select-none" title="Visible en Tienda General (/catalogo)">
            <input type="checkbox" ${isStoreVisible ? 'checked' : ''} data-id="${safeId}" class="store-toggle sr-only peer">
            <div class="w-8 h-4.5 bg-stone-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-stone-300 after:border after:rounded-full after:h-3.5 after:w-3.5 after:transition-all peer-checked:bg-blue-600 relative"></div>
            <span class="text-[11px] font-semibold w-14 text-left ${isStoreVisible ? 'text-blue-700' : 'text-stone-400'}">
              ${isStoreVisible ? 'Visible' : 'Oculto'}
            </span>
          </label>
        </td>

        <td class="py-3 px-3 text-center">
          <select data-id="${safeId}" aria-label="Modalidad en Salones para ${safeName}"
            class="salon-mode-select rounded-xl border px-2 py-1.5 text-[11px] font-bold cursor-pointer outline-none transition-colors ${getSalonSelectClass(salonMode)}">
            <option value="none" ${salonMode === 'none' ? 'selected' : ''}>No</option>
            <option value="consignacion" ${salonMode === 'consignacion' ? 'selected' : ''}>Consignación</option>
            <option value="directa" ${salonMode === 'directa' ? 'selected' : ''}>Directa</option>
          </select>
        </td>

        <td class="py-3 px-4 text-right">
          <div class="inline-flex items-center gap-1.5">
            <button type="button" data-edit-id="${safeId}" title="Editar detalles" aria-label="Editar ${safeName}"
              class="btn-edit size-10 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-xs flex items-center justify-center transition-colors cursor-pointer">
              ✎
            </button>
            <button type="button" data-delete-id="${safeId}" data-name="${safeName}" title="Eliminar del inventario" aria-label="Eliminar ${safeName}"
              class="btn-delete size-10 rounded-xl bg-stone-100 hover:bg-rose-100 text-stone-700 hover:text-rose-600 font-bold text-xs flex items-center justify-center transition-colors cursor-pointer">
              🗑
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  const mobileCards = currentItems.map(p => {
    const isAvailable = p.disponible !== false;
    const isStoreVisible = p.visible_tienda !== false;
    const salonMode = normalizeSalonMode(p.salon_modalidad, p.apto_consignacion === true, p.categoria);
    const safeId = escapeHtml(p.id);
    const safeName = escapeHtml(p.nombre);
    const safeCat = escapeHtml(p.categoria);
    const meta = adminMetaMap[p.id];
    const margin = calculateMarginInfo(p.precio, meta?.costo);

    return `
      <div class="p-3.5 space-y-2.5">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <p class="font-bold text-sm text-ink leading-snug break-words">${safeName}</p>
            <div class="flex items-center gap-1.5 flex-wrap mt-1">
              <span class="px-2 py-0.5 rounded text-[10px] font-bold bg-stone-100 text-stone-700">${safeCat}</span>
              ${p.unidad === 'kg' ? '<span class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-900">⚖️ /kg</span>' : ''}
              ${margin ? `<span class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-800">Margen ${margin.marginPct}%</span>` : ''}
            </div>
          </div>
          <div class="flex items-center gap-1 shrink-0">
            <button type="button" data-edit-id="${safeId}" aria-label="Editar ${safeName}"
              class="btn-edit size-10 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-xs flex items-center justify-center cursor-pointer">✎</button>
            <button type="button" data-delete-id="${safeId}" data-name="${safeName}" aria-label="Eliminar ${safeName}"
              class="btn-delete size-10 rounded-xl bg-stone-100 hover:bg-rose-100 text-stone-700 font-bold text-xs flex items-center justify-center cursor-pointer">🗑</button>
          </div>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div class="inline-flex items-center gap-1">
            <span class="text-xs font-bold text-stone-400">$</span>
            <input type="number" step="50" min="0" value="${Number(p.precio) || 0}"
              data-id="${safeId}" aria-label="Precio de ${safeName}"
              class="price-input w-24 rounded-xl bg-stone-100 border border-stone-200 px-2.5 py-2 text-xs font-black text-ink text-right" />
          </div>
          <div class="flex flex-wrap items-center gap-2.5 text-[11px] font-semibold">
            <label class="inline-flex items-center gap-1 cursor-pointer">
              <input type="checkbox" ${isAvailable ? 'checked' : ''} data-id="${safeId}" class="stock-toggle rounded">
              <span class="${isAvailable ? 'text-emerald-700' : 'text-stone-400'}">Stock</span>
            </label>
            <label class="inline-flex items-center gap-1 cursor-pointer">
              <input type="checkbox" ${isStoreVisible ? 'checked' : ''} data-id="${safeId}" class="store-toggle rounded">
              <span class="${isStoreVisible ? 'text-blue-700' : 'text-stone-400'}">Tienda</span>
            </label>
            <select data-id="${safeId}" aria-label="Modalidad en Salones para ${safeName}"
              class="salon-mode-select rounded-lg border px-2 py-1 text-[11px] font-bold cursor-pointer ${getSalonSelectClass(salonMode)}">
              <option value="none" ${salonMode === 'none' ? 'selected' : ''}>Salón: No</option>
              <option value="consignacion" ${salonMode === 'consignacion' ? 'selected' : ''}>Salón: Consig.</option>
              <option value="directa" ${salonMode === 'directa' ? 'selected' : ''}>Salón: Directa</option>
            </select>
          </div>
        </div>
      </div>
    `;
  }).join('');

  tableContainer.innerHTML = `
    <div class="sm:hidden divide-y divide-line">${mobileCards}</div>
    <div class="hidden sm:block overflow-x-auto">
      <table class="w-full text-left border-collapse min-w-[680px]">
        <thead>
          <tr class="border-b border-line bg-stone-50/70 text-[11px] font-bold text-stone-500 uppercase tracking-wider select-none">
            <th id="sort-col-nombre" class="py-3 px-4 cursor-pointer hover:bg-stone-100 transition-colors" title="Hacé clic para ordenar por nombre de producto">
              <div class="flex items-center gap-1.5">
                <span>Producto</span>
                <span class="text-[10px] font-bold ${sortField === 'nombre' ? 'text-ink' : 'text-stone-400'}">${arrowNombre}</span>
              </div>
            </th>
            <th id="sort-col-precio" class="py-3 px-3 text-right w-32 cursor-pointer hover:bg-stone-100 transition-colors" title="Hacé clic para ordenar por precio">
              <div class="flex items-center gap-1.5 justify-end">
                <span>Precio ($)</span>
                <span class="text-[10px] font-bold ${sortField === 'precio' ? 'text-ink' : 'text-stone-400'}">${arrowPrecio}</span>
              </div>
            </th>
            <th class="py-3 px-3 text-center w-28">Stock</th>
            <th class="py-3 px-3 text-center w-28">Tienda</th>
            <th class="py-3 px-3 text-center w-28">Salones</th>
            <th class="py-3 px-4 text-right w-24">Acciones</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-line text-xs">
          ${desktopRows}
        </tbody>
      </table>
    </div>
  `;

  if (paginationContainer) {
    paginationContainer.innerHTML = `
      <div class="text-stone-500 font-medium text-xs">
        Mostrando <span class="font-bold text-ink">${startIndex + 1}</span> a <span class="font-bold text-ink">${endIndex}</span> de <span class="font-bold text-ink">${totalItems}</span> productos
      </div>

      <div class="flex items-center gap-4">
        <div class="flex items-center gap-1.5 text-xs text-stone-500">
          <span>Por pág:</span>
          <select id="select-page-size" aria-label="Cantidad de productos por página" class="bg-white border border-stone-200 rounded-lg px-2 py-1 text-xs font-semibold text-ink outline-none cursor-pointer">
            <option value="10" ${pageSize === 10 ? 'selected' : ''}>10</option>
            <option value="15" ${pageSize === 15 ? 'selected' : ''}>15</option>
            <option value="25" ${pageSize === 25 ? 'selected' : ''}>25</option>
            <option value="50" ${pageSize === 50 ? 'selected' : ''}>50</option>
          </select>
        </div>

        <div class="inline-flex items-center gap-1">
          <button type="button" id="btn-page-prev" ${currentPage <= 1 ? 'disabled' : ''}
            class="px-2.5 py-1 rounded-lg border border-stone-200 text-xs font-bold transition-colors ${
              currentPage <= 1 ? 'text-stone-300 border-stone-100 cursor-not-allowed' : 'bg-white hover:bg-stone-100 text-stone-700 cursor-pointer'
            }">
            ← Ant
          </button>

          <span class="px-2 py-1 text-xs font-bold text-ink">
            ${currentPage} / ${totalPages}
          </span>

          <button type="button" id="btn-page-next" ${currentPage >= totalPages ? 'disabled' : ''}
            class="px-2.5 py-1 rounded-lg border border-stone-200 text-xs font-bold transition-colors ${
              currentPage >= totalPages ? 'text-stone-300 border-stone-100 cursor-not-allowed' : 'bg-white hover:bg-stone-100 text-stone-700 cursor-pointer'
            }">
            Sig →
          </button>
        </div>
      </div>
    `;

    document.getElementById('btn-page-prev')?.addEventListener('click', () => {
      if (currentPage > 1) {
        currentPage--;
        renderProducts();
      }
    });
    document.getElementById('btn-page-next')?.addEventListener('click', () => {
      if (currentPage < totalPages) {
        currentPage++;
        renderProducts();
      }
    });
    document.getElementById('select-page-size')?.addEventListener('change', (e) => {
      pageSize = parseInt(e.target.value, 10) || 15;
      currentPage = 1;
      renderProducts();
    });
  }

  tableContainer.querySelector('#sort-col-nombre')?.addEventListener('click', () => {
    if (sortField === 'nombre') sortDirection = sortDirection === 'asc' ? 'desc' : 'asc';
    else { sortField = 'nombre'; sortDirection = 'asc'; }
    currentPage = 1;
    renderProducts();
  });

  tableContainer.querySelector('#sort-col-precio')?.addEventListener('click', () => {
    if (sortField === 'precio') sortDirection = sortDirection === 'asc' ? 'desc' : 'asc';
    else { sortField = 'precio'; sortDirection = 'asc'; }
    currentPage = 1;
    renderProducts();
  });

  tableContainer.querySelectorAll('.price-input').forEach(input => {
    input.addEventListener('change', async (e) => {
      const id = e.target.getAttribute('data-id');
      const val = parseFloat(e.target.value);
      if (isNaN(val) || val < 0) {
        showToast('Precio inválido', true);
        return;
      }
      const { error } = await sbClient.from('productos').update({ precio: val }).eq('id', id);
      if (error) {
        showToast('Error al actualizar precio: ' + error.message, true);
      } else {
        const prod = products.find(x => x.id === id);
        if (prod) prod.precio = val;
        showToast(`Precio actualizado: $${val.toLocaleString('es-AR')}`);
        renderProducts();
      }
    });
  });

  tableContainer.querySelectorAll('.stock-toggle').forEach(chk => {
    chk.addEventListener('change', async (e) => {
      const id = e.target.getAttribute('data-id');
      const isAvailable = e.target.checked;
      const res = await toggleProductAvailability(id, isAvailable);
      if (!res.success) {
        showToast('Error al actualizar disponibilidad', true);
        renderProducts();
      } else {
        const prod = products.find(x => x.id === id);
        if (prod) prod.disponible = isAvailable;
        renderStats();
        renderStatusFilters();
        renderProducts();
        showToast(isAvailable ? 'Marcado como En Stock' : 'Marcado como Agotado');
      }
    });
  });

  tableContainer.querySelectorAll('.store-toggle').forEach(chk => {
    chk.addEventListener('change', async (e) => {
      const id = e.target.getAttribute('data-id');
      const isPublic = e.target.checked;
      const res = await toggleProductStoreVisibility(id, isPublic);
      if (!res.success) {
        showToast(
          res.legacySchemaFallback
            ? 'Ejecutá la migración SQL de canales para usar visibilidad de Tienda'
            : 'Error al actualizar visibilidad en Tienda',
          true
        );
        renderProducts();
      } else {
        const prod = products.find(x => x.id === id);
        if (prod) prod.visible_tienda = isPublic;
        renderStatusFilters();
        renderProducts();
        showToast(isPublic ? 'Visible en Tienda (/catalogo)' : 'Oculto de Tienda (/catalogo)');
      }
    });
  });

  tableContainer.querySelectorAll('.salon-mode-select').forEach(sel => {
    sel.addEventListener('change', async (e) => {
      const id = e.target.getAttribute('data-id');
      const nextMode = normalizeSalonMode(e.target.value, false);
      const res = await updateProductSalonMode(id, nextMode);
      if (!res.success) {
        showToast('Error al actualizar canal Salones', true);
        renderProducts();
      } else {
        const prod = products.find(x => x.id === id);
        if (prod) {
          prod.salon_modalidad = nextMode;
          prod.apto_consignacion = nextMode !== 'none';
          prod.mostrar_en_precios = nextMode !== 'none';
        }
        renderStatusFilters();
        renderProducts();
        const label = nextMode === 'consignacion'
          ? 'Habilitado en Salones (A consignación)'
          : nextMode === 'directa'
            ? 'Habilitado en Salones (Venta directa sin consignación)'
            : 'Retirado de Salones (/eventos)';
        showToast(label);
      }
    });
  });

  tableContainer.querySelectorAll('.btn-edit').forEach(btn => {
    btn.addEventListener('click', () => {
      openEditModal(btn.getAttribute('data-edit-id'));
    });
  });

  tableContainer.querySelectorAll('.btn-delete').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-delete-id');
      const name = btn.getAttribute('data-name');
      if (!confirm(`¿Estás seguro de que querés eliminar "${name}" del inventario?`)) return;

      const res = await apiDeleteProduct(id);
      if (!res.success) {
        showToast('Error al eliminar producto', true);
      } else {
        products = products.filter(p => p.id !== id);
        renderStats();
        renderCategoriesFilters();
        renderStatusFilters();
        renderProducts();
        loadAdminCategories(products);
        refreshConsignmentProducts(products);
        showToast(`"${name}" eliminado`);
      }
    });
  });
}

function updateModalMarginPreview() {
  const price = Number(document.getElementById('prod-price')?.value || 0);
  const cost = Number(document.getElementById('prod-cost')?.value || 0);
  const box = document.getElementById('prod-margin-preview');
  if (!box) return;

  const info = calculateMarginInfo(price, cost);
  if (!info) {
    box.classList.add('hidden');
    return;
  }
  box.textContent = `Ganancia unitaria: $${info.profit.toLocaleString('es-AR')} (${info.marginPct}% margen)`;
  box.classList.remove('hidden');
}

function openEditModal(id) {
  const modal = document.getElementById('product-modal');
  const p = products.find(x => x.id === id);
  if (!p || !modal) return;

  populateCategorySelect();

  document.getElementById('modal-title').textContent = 'Editar Producto';
  document.getElementById('prod-id').value = p.id;
  document.getElementById('prod-name').value = p.nombre;
  document.getElementById('prod-category').value = p.categoria;
  document.getElementById('prod-price').value = p.precio;
  const unitSelect = document.getElementById('prod-unit');
  if (unitSelect) unitSelect.value = p.unidad || 'c/u';
  document.getElementById('prod-desc').value = p.descripcion || '';
  document.getElementById('prod-available').checked = p.disponible !== false;
  const catChk = document.getElementById('prod-catalog');
  if (catChk) catChk.checked = p.visible_tienda !== false;
  const salonModeSelect = document.getElementById('prod-salon-mode');
  if (salonModeSelect) {
    salonModeSelect.value = normalizeSalonMode(p.salon_modalidad, p.apto_consignacion === true, p.categoria);
  }
  const consigPrice = document.getElementById('prod-consignacion-price');
  if (consigPrice) consigPrice.value = p.precio_consignacion || '';

  const meta = adminMetaMap[p.id] || {};
  const costEl = document.getElementById('prod-cost');
  if (costEl) costEl.value = meta.costo || '';
  const supEl = document.getElementById('prod-supplier');
  if (supEl) supEl.value = meta.proveedor || '';
  const supConsigEl = document.getElementById('prod-consignacion-supplier');
  if (supConsigEl) supConsigEl.checked = Boolean(meta.es_consignacion_proveedor);
  updateModalMarginPreview();

  modal.showModal();
}

export async function exportProducts(format = 'xlsx') {
  if (!products || products.length === 0) {
    showToast('No hay productos para exportar', true);
    return;
  }

  const exportList = activeAdminCat === 'Todos'
    ? [...products]
    : products.filter(p => p.categoria === activeAdminCat);

  if (!exportList.length) {
    showToast(`No hay productos en la categoría "${activeAdminCat}"`, true);
    return;
  }

  let XLSX;
  try {
    const mod = await import('xlsx');
    XLSX = mod.default || mod;
  } catch (err) {
    console.error('Error loading xlsx:', err);
    showToast('No se pudo cargar el exportador de Excel', true);
    return;
  }

  exportList.sort((a, b) => {
    if (sortField === 'nombre') {
      const comp = (a.nombre || '').localeCompare(b.nombre || '', 'es', { sensitivity: 'base' });
      return sortDirection === 'asc' ? comp : -comp;
    }
    if (sortField === 'precio') {
      const comp = (Number(a.precio) || 0) - (Number(b.precio) || 0);
      return sortDirection === 'asc' ? comp : -comp;
    }
    return 0;
  });

  const data = exportList.map(p => {
    const meta = adminMetaMap[p.id];
    const salonMode = normalizeSalonMode(p.salon_modalidad, p.apto_consignacion === true, p.categoria);
    const salonLabel = salonMode === 'consignacion'
      ? 'Consignación'
      : salonMode === 'directa'
        ? 'Directa'
        : 'No';
    return {
      'Código': p.id || '',
      'Producto': p.nombre || '',
      'Categoría': p.categoria || '',
      'Unidad': p.unidad === 'kg' ? 'kg' : 'c/u',
      'Precio ($)': Number(p.precio) || 0,
      'Costo ($)': meta?.costo || '',
      'Proveedor': meta?.proveedor || '',
      'Stock': p.disponible !== false ? 'En Stock' : 'Agotado',
      'Visible en Tienda (/catalogo)': p.visible_tienda !== false ? 'Visible' : 'Oculto',
      'Modalidad Salones (/eventos)': salonLabel,
      'Precio Salón ($)': p.precio_consignacion || '',
      'Descripción': p.descripcion || ''
    };
  });

  const worksheet = XLSX.utils.json_to_sheet(data);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Inventario');

  const catSlug = activeAdminCat === 'Todos' ? 'completo' : activeAdminCat.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const dateStr = new Date().toISOString().slice(0, 10);

  if (format === 'xlsx') {
    XLSX.writeFile(workbook, `inventario_quique_${catSlug}_${dateStr}.xlsx`);
    showToast(`Excel descargado (${exportList.length} productos)`);
  } else {
    XLSX.writeFile(workbook, `inventario_quique_${catSlug}_${dateStr}.csv`, { bookType: 'csv' });
    showToast(`CSV descargado (${exportList.length} productos)`);
  }
}

function updateBulkPricePreview() {
  const scopeCat = document.getElementById('bulk-scope-cat')?.value || 'Todos';
  const channel = document.getElementById('bulk-channel')?.value || 'tienda';
  const pct = parseFloat(document.getElementById('bulk-pct-input')?.value || '0');
  const rounding = parseInt(document.getElementById('bulk-rounding')?.value || '50', 10);
  const previewBox = document.getElementById('bulk-preview-box');
  if (!previewBox) return;

  const targets = products.filter(p => {
    const matchCat = scopeCat === 'Todos' || p.categoria === scopeCat;
    if (!matchCat) return false;
    if (channel === 'salon') return p.apto_consignacion === true && Number(p.precio_consignacion) > 0;
    return true;
  });

  if (!targets.length || !pct) {
    previewBox.textContent = targets.length
      ? `${targets.length} producto(s) seleccionados. Ingresá un porcentaje distinto de 0.`
      : 'No hay productos alcanzados con esos filtros.';
    return;
  }

  const sample = targets.slice(0, 3).map(p => {
    const base = channel === 'salon' ? Number(p.precio_consignacion) : Number(p.precio);
    const next = applyBulkPercentage(base, pct, rounding);
    return `${escapeHtml(p.nombre)}: $${base.toLocaleString('es-AR')} → $${next.toLocaleString('es-AR')}`;
  }).join(' · ');

  previewBox.innerHTML = `<strong>${targets.length} producto(s)</strong> se actualizarán. Ej: ${sample}`;
}

export function initAdminProducts() {
  const adminSearch = document.getElementById('admin-search');
  const adminSearchClear = document.getElementById('admin-search-clear');
  if (adminSearch) {
    adminSearch.addEventListener('input', (e) => {
      adminQuery = e.target.value.trim();
      if (adminSearchClear) adminSearchClear.classList.toggle('hidden', adminQuery.length === 0);
      currentPage = 1;
      renderProducts();
    });
  }
  if (adminSearchClear && adminSearch) {
    adminSearchClear.addEventListener('click', () => {
      adminSearch.value = '';
      adminQuery = '';
      adminSearchClear.classList.add('hidden');
      currentPage = 1;
      adminSearch.focus();
      renderProducts();
    });
  }

  const statusSelect = document.getElementById('admin-status-select');
  if (statusSelect) {
    statusSelect.addEventListener('change', (e) => {
      activeStatusFilter = e.target.value || 'todos';
      currentPage = 1;
      renderStatusFilters();
      renderProducts();
    });
  }

  const catPicker = document.getElementById('admin-cat-picker');
  const catTrigger = document.getElementById('admin-cat-trigger');
  const catSearch = document.getElementById('admin-cat-search');
  if (catTrigger) {
    catTrigger.addEventListener('click', () => {
      setCatPickerOpen(!catPickerOpen);
    });
  }
  if (catSearch) {
    catSearch.addEventListener('input', (e) => {
      catSearchQuery = e.target.value.trim();
      renderCategoriesFilters();
    });
    catSearch.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setCatPickerOpen(false);
        catTrigger?.focus();
      } else if (e.key === 'Enter') {
        const firstOption = document.querySelector('#admin-categories .admin-cat-btn');
        if (firstOption) {
          e.preventDefault();
          firstOption.click();
        }
      }
    });
  }
  document.addEventListener('click', (e) => {
    if (catPickerOpen && catPicker && !catPicker.contains(e.target)) {
      setCatPickerOpen(false);
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && catPickerOpen) {
      setCatPickerOpen(false);
      catTrigger?.focus();
    }
  });

  document.getElementById('export-products-xlsx-btn')?.addEventListener('click', () => exportProducts('xlsx'));
  document.getElementById('export-products-csv-btn')?.addEventListener('click', () => exportProducts('csv'));

  const modal = document.getElementById('product-modal');
  const addProdBtn = document.getElementById('add-product-btn');
  const cancelModalBtn = document.getElementById('cancel-modal-btn');
  const prodForm = document.getElementById('product-form');
  const btnQuickCat = document.getElementById('btn-quick-new-cat');

  document.getElementById('prod-price')?.addEventListener('input', updateModalMarginPreview);
  document.getElementById('prod-cost')?.addEventListener('input', updateModalMarginPreview);

  if (btnQuickCat) {
    btnQuickCat.addEventListener('click', () => {
      const catModal = document.getElementById('category-modal');
      if (catModal) {
        document.getElementById('cat-id').value = '';
        document.getElementById('cat-name').value = '';
        catModal.showModal();
      }
    });
  }

  if (addProdBtn && modal) {
    addProdBtn.addEventListener('click', () => {
      populateCategorySelect();
      document.getElementById('modal-title').textContent = 'Nuevo Producto';
      document.getElementById('prod-id').value = '';
      document.getElementById('prod-name').value = '';
      const catSelect = document.getElementById('prod-category');
      if (catSelect) {
        catSelect.value = (activeAdminCat !== 'Todos' && categoriesList.some(c => c.nombre === activeAdminCat))
          ? activeAdminCat
          : (categoriesList[0]?.nombre || 'Bebidas');
      }
      document.getElementById('prod-price').value = '';
      const unitSelect = document.getElementById('prod-unit');
      if (unitSelect) unitSelect.value = 'c/u';
      document.getElementById('prod-desc').value = '';
      document.getElementById('prod-available').checked = true;
      const catChk = document.getElementById('prod-catalog');
      if (catChk) catChk.checked = true;
      const salonModeSelect = document.getElementById('prod-salon-mode');
      if (salonModeSelect) salonModeSelect.value = 'none';
      const consigPrice = document.getElementById('prod-consignacion-price');
      if (consigPrice) consigPrice.value = '';
      const costEl = document.getElementById('prod-cost');
      if (costEl) costEl.value = '';
      const supEl = document.getElementById('prod-supplier');
      if (supEl) supEl.value = '';
      const supConsigEl = document.getElementById('prod-consignacion-supplier');
      if (supConsigEl) supConsigEl.checked = false;
      updateModalMarginPreview();
      modal.showModal();
    });
  }

  cancelModalBtn?.addEventListener('click', () => modal?.close());

  if (prodForm) {
    prodForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const idInput = document.getElementById('prod-id').value.trim();
      const name = document.getElementById('prod-name').value.trim();
      const category = document.getElementById('prod-category').value.trim();
      const price = parseFloat(document.getElementById('prod-price').value);
      const unit = document.getElementById('prod-unit')?.value || 'c/u';
      const desc = document.getElementById('prod-desc').value.trim();
      const available = document.getElementById('prod-available').checked;
      const visibleTienda = document.getElementById('prod-catalog').checked;
      const salonModalidad = normalizeSalonMode(
        document.getElementById('prod-salon-mode')?.value,
        false,
        category
      );
      const aptoConsignacion = salonModalidad !== 'none';
      const consigPriceRaw = document.getElementById('prod-consignacion-price')?.value;
      const precioConsignacion = consigPriceRaw && Number(consigPriceRaw) > 0 ? parseFloat(consigPriceRaw) : null;

      const costRaw = document.getElementById('prod-cost')?.value;
      const proveedor = document.getElementById('prod-supplier')?.value.trim() || '';
      const esConsigSup = document.getElementById('prod-consignacion-supplier')?.checked || false;

      const isDuplicate = products.some(p =>
        p.id !== idInput && p.nombre.trim().toLowerCase() === name.toLowerCase()
      );
      if (isDuplicate) {
        showToast(`Ya existe un producto con el nombre "${name}". No se permiten duplicados.`, true);
        return;
      }

      const saveBtn = document.getElementById('save-prod-btn');
      saveBtn.disabled = true;
      saveBtn.textContent = 'Guardando...';

      const prodId = idInput || (name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') + '-' + Date.now().toString().slice(-4));
      const payload = {
        id: prodId,
        nombre: name,
        categoria: category,
        precio: price,
        descripcion: desc,
        disponible: available,
        visible_tienda: visibleTienda,
        salon_modalidad: salonModalidad,
        apto_consignacion: aptoConsignacion,
        mostrar_en_precios: aptoConsignacion,
        precio_consignacion: precioConsignacion,
        unidad: unit
      };

      const res = await saveProduct(payload);
      await saveProductAdminMeta(prodId, {
        costo: costRaw ? parseFloat(costRaw) : null,
        proveedor,
        es_consignacion_proveedor: esConsigSup
      });

      saveBtn.disabled = false;
      saveBtn.textContent = 'Guardar';

      if (!res.success) {
        showToast('Error al guardar el producto', true);
      } else {
        modal?.close();
        showToast(idInput ? 'Producto actualizado' : 'Producto creado con éxito');
        loadProducts();
      }
    });
  }

  // Bulk Price Modal
  const bulkModal = document.getElementById('bulk-price-modal');
  const bulkForm = document.getElementById('bulk-price-form');
  document.getElementById('btn-open-bulk-price')?.addEventListener('click', () => {
    populateCategorySelect();
    updateBulkPricePreview();
    bulkModal?.showModal();
  });
  document.getElementById('cancel-bulk-price-btn')?.addEventListener('click', () => bulkModal?.close());
  ['bulk-scope-cat', 'bulk-channel', 'bulk-pct-input', 'bulk-rounding'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', updateBulkPricePreview);
    document.getElementById(id)?.addEventListener('change', updateBulkPricePreview);
  });

  if (bulkForm && bulkModal) {
    bulkForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const scopeCat = document.getElementById('bulk-scope-cat').value;
      const channel = document.getElementById('bulk-channel').value;
      const pct = parseFloat(document.getElementById('bulk-pct-input').value);
      const rounding = parseInt(document.getElementById('bulk-rounding').value, 10) || 50;

      if (!pct || Number.isNaN(pct)) {
        showToast('Ingresá un porcentaje válido', true);
        return;
      }

      const targets = products.filter(p => scopeCat === 'Todos' || p.categoria === scopeCat);
      if (!targets.length) {
        showToast('No hay productos en esa selección', true);
        return;
      }

      const applyBtn = document.getElementById('apply-bulk-price-btn');
      applyBtn.disabled = true;
      applyBtn.textContent = 'Actualizando...';

      let updatedCount = 0;
      for (const p of targets) {
        const nextProd = { ...p };
        let touched = false;

        if (channel === 'tienda' || channel === 'ambos') {
          nextProd.precio = applyBulkPercentage(p.precio, pct, rounding);
          touched = true;
        }
        if ((channel === 'salon' || channel === 'ambos') && p.apto_consignacion && Number(p.precio_consignacion) > 0) {
          nextProd.precio_consignacion = applyBulkPercentage(p.precio_consignacion, pct, rounding);
          touched = true;
        }

        if (touched) {
          const res = await saveProduct(nextProd);
          if (res.success) updatedCount++;
        }
      }

      applyBtn.disabled = false;
      applyBtn.textContent = 'Aplicar Ajuste';
      bulkModal.close();
      showToast(`${updatedCount} producto(s) actualizados (${pct > 0 ? '+' : ''}${pct}%)`);
      loadProducts();
    });
  }

  // Import Excel / CSV / ODS Modal
  const importModal = document.getElementById('import-products-modal');
  const importFileInput = document.getElementById('import-file-input');
  const importPreview = document.getElementById('import-preview-box');
  const importConfirmBtn = document.getElementById('import-confirm-btn');

  document.getElementById('btn-open-import-xlsx')?.addEventListener('click', () => {
    pendingImportPlan = null;
    if (importFileInput) importFileInput.value = '';
    if (importPreview) importPreview.textContent = 'Seleccioná un archivo .xlsx, .csv o .ods para previsualizar cambios.';
    if (importConfirmBtn) importConfirmBtn.disabled = true;
    importModal?.showModal();
  });

  document.getElementById('cancel-import-btn')?.addEventListener('click', () => importModal?.close());

  importFileInput?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file || !importPreview || !importConfirmBtn) return;

    importPreview.textContent = 'Leyendo planilla...';
    importConfirmBtn.disabled = true;

    try {
      const mod = await import('xlsx');
      const XLSX = mod.default || mod;
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(firstSheet, { defval: '' });

      pendingImportPlan = parseSpreadsheetRowsToProducts(rows, products);
      const { toCreate, toUpdate, skipped } = pendingImportPlan;
      const totalValid = toCreate.length + toUpdate.length;

      if (!totalValid) {
        importPreview.textContent = 'No encontramos filas válidas con Producto y Precio.';
        return;
      }

      importPreview.innerHTML = `
        <p class="font-bold text-espresso">Listo para importar: ${toUpdate.length} actualización(es) y ${toCreate.length} producto(s) nuevo(s).</p>
        <p class="text-[11px] text-muted mt-1">Filas omitidas (encabezados o sin precio): ${skipped.length}</p>
      `;
      importConfirmBtn.disabled = false;
    } catch (err) {
      console.error('Import error:', err);
      importPreview.textContent = 'No se pudo leer el archivo. Verificá que sea Excel (.xlsx), CSV o ODS válido.';
    }
  });

  importConfirmBtn?.addEventListener('click', async () => {
    if (!pendingImportPlan) return;
    const allItems = [...pendingImportPlan.toUpdate, ...pendingImportPlan.toCreate];
    if (!allItems.length) return;

    importConfirmBtn.disabled = true;
    importConfirmBtn.textContent = 'Importando...';

    let okCount = 0;
    for (const item of allItems) {
      const res = await saveProduct(item);
      if (res.success) okCount++;
    }

    importConfirmBtn.disabled = false;
    importConfirmBtn.textContent = 'Confirmar Importación';
    importModal?.close();
    showToast(`Importación completada: ${okCount} producto(s) guardados`);
    loadProducts();
  });
}
