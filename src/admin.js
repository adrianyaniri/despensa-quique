import { initAdminAuth } from './pages/admin/admin-auth.js';
import { initAdminSettings } from './pages/admin/admin-settings.js';
import { initAdminProducts, loadProducts } from './pages/admin/admin-products.js';
import { initAdminCategories } from './pages/admin/admin-categories.js';
import { initAdminOffers, loadOfertas } from './pages/admin/admin-offers.js';
import { initAdminPosters, setupPrintPoster } from './pages/admin/admin-poster.js';
import { initAdminOrders, loadOrders } from './pages/admin/admin-orders.js';
import { initAdminConsignments, loadConsignments } from './pages/admin/admin-consignments.js';

const TABS = ['products', 'orders', 'consignments', 'ofertas', 'categories', 'posters'];
let isAdminLoggedIn = false;
let lastFocusRefresh = 0;

export function switchAdminTab(target) {
  TABS.forEach(key => {
    const btn = document.getElementById(`tab-btn-${key}`);
    const sec = document.getElementById(`section-${key}`);
    const isActive = key === target;

    if (sec) sec.classList.toggle('hidden', !isActive);
    if (btn) {
      if (!isActive) {
        btn.className = 'tab-nav-btn shrink-0 px-3 sm:px-4 py-2.5 text-xs font-bold border-b-2 border-transparent text-stone-500 hover:text-ink flex items-center gap-1.5 cursor-pointer transition-all';
      } else if (key === 'ofertas') {
        btn.className = 'tab-nav-btn shrink-0 px-3 sm:px-4 py-2.5 text-xs font-bold border-b-2 border-amber-600 text-amber-700 flex items-center gap-1.5 cursor-pointer transition-all';
      } else {
        btn.className = 'tab-nav-btn shrink-0 px-3 sm:px-4 py-2.5 text-xs font-bold border-b-2 border-ink text-ink flex items-center gap-1.5 cursor-pointer transition-all';
      }
    }
  });

  if (isAdminLoggedIn) {
    if (target === 'orders') loadOrders();
    else if (target === 'consignments') loadConsignments();
  }
}

function initAdminTabs() {
  TABS.forEach(key => {
    document.getElementById(`tab-btn-${key}`)?.addEventListener('click', () => switchAdminTab(key));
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
initAdminConsignments();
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
    isAdminLoggedIn = true;
    loadProducts();
    loadOfertas();
    loadOrders();
    loadConsignments();
    setupPrintPoster('precios');
  },
  onLogout: () => {
    isAdminLoggedIn = false;
  }
});
