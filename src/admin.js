import { initAdminAuth } from './pages/admin/admin-auth.js';
import { initAdminSettings } from './pages/admin/admin-settings.js';
import { initAdminProducts, loadProducts } from './pages/admin/admin-products.js';
import { initAdminCategories } from './pages/admin/admin-categories.js';
import { initAdminOffers, loadOfertas } from './pages/admin/admin-offers.js';
import { initAdminPosters, setupPrintPoster } from './pages/admin/admin-poster.js';
import { initAdminOrders, loadOrders } from './pages/admin/admin-orders.js';
import { initAdminConsignments, loadConsignments } from './pages/admin/admin-consignments.js';
import { initAdminAccounting } from './pages/admin/admin-accounting.js';

const TABS = ['dashboard', 'products', 'orders', 'consignments', 'accounting', 'ofertas', 'categories', 'posters'];
let isAdminLoggedIn = false;
let lastFocusRefresh = 0;

export function switchAdminTab(target) {
  TABS.forEach(key => {
    const btn = document.getElementById(`tab-btn-${key}`);
    const sec = document.getElementById(`section-${key}`);
    const isActive = key === target;

    if (sec) sec.classList.toggle('hidden', !isActive);
    if (btn) {
      btn.setAttribute('aria-current', isActive ? 'page' : 'false');
      btn.className = isActive
        ? 'tab-nav-btn min-h-11 rounded-xl px-3.5 text-xs font-bold bg-espresso text-white inline-flex items-center gap-2 cursor-pointer transition-colors'
        : 'tab-nav-btn min-h-11 rounded-xl px-3.5 text-xs font-bold bg-white text-ink border border-line hover:bg-surface-warm inline-flex items-center gap-2 cursor-pointer transition-colors';

      const badge = btn.querySelector('.tab-badge');
      if (badge) {
        badge.className = isActive
          ? 'tab-badge rounded-full bg-white/15 text-tan-hover px-2 py-0.5 text-[10px] font-bold tabular-nums'
          : 'tab-badge rounded-full bg-surface-warm text-espresso px-2 py-0.5 text-[10px] font-bold tabular-nums';
      }
    }
  });

  if (isAdminLoggedIn) {
    if (target === 'dashboard' || target === 'accounting') {
      loadConsignments().then(() => loadOrders());
    } else if (target === 'orders') {
      loadConsignments().then(() => loadOrders());
    } else if (target === 'consignments') {
      loadConsignments();
    }
  }
}

function initAdminTabs() {
  TABS.forEach(key => {
    document.getElementById(`tab-btn-${key}`)?.addEventListener('click', () => switchAdminTab(key));
  });
  document.querySelectorAll('[data-kpi-tab]').forEach(card => {
    card.addEventListener('click', () => {
      const target = card.getAttribute('data-kpi-tab');
      if (target) switchAdminTab(target);
    });
  });
}

// Menú Desplegable de Ajustes Admin
const adminMenu = document.getElementById('admin-menu-dropdown');
if (adminMenu) {
  document.addEventListener('click', (e) => {
    if (adminMenu.open && !adminMenu.contains(e.target)) {
      adminMenu.removeAttribute('open');
    }
  });
  adminMenu.querySelectorAll('button').forEach(btn => {
    btn.addEventListener('click', () => {
      adminMenu.removeAttribute('open');
    });
  });
}

// ================== ORQUESTACIÓN PRINCIPAL ==================
initAdminTabs();
initAdminProducts();
initAdminCategories(() => loadProducts());
initAdminOffers();
initAdminOrders();
initAdminConsignments({ onLinkedOrderUpdated: () => loadOrders() });
initAdminAccounting();
initAdminSettings(() => setupPrintPoster('precios'));
initAdminPosters();

window.addEventListener('focus', () => {
  if (!isAdminLoggedIn) return;
  const now = Date.now();
  if (now - lastFocusRefresh < 2000) return;
  lastFocusRefresh = now;
  loadOrders();
  loadConsignments();
});

window.addEventListener('storage', (e) => {
  if (!isAdminLoggedIn) return;
  if (e.key === 'quique_pedidos_local_v1') loadOrders();
  if (e.key === 'quique_consignaciones_v1') loadConsignments();
});

initAdminAuth({
  onLogin: () => {
    switchAdminTab('dashboard');
    isAdminLoggedIn = true;
    loadProducts();
    loadOfertas();
    loadConsignments().then(() => loadOrders());
    setupPrintPoster('precios');
  },
  onLogout: () => {
    isAdminLoggedIn = false;
  }
});
