import { initAdminAuth } from './pages/admin/admin-auth.js';
import { initAdminSettings } from './pages/admin/admin-settings.js';
import { initAdminProducts, loadProducts } from './pages/admin/admin-products.js';
import { initAdminCategories } from './pages/admin/admin-categories.js';
import { initAdminOffers, loadOfertas } from './pages/admin/admin-offers.js';
import { initAdminPosters, setupPrintPoster } from './pages/admin/admin-poster.js';
import { initAdminOrders, loadOrders } from './pages/admin/admin-orders.js';
import { initAdminConsignments, loadConsignments } from './pages/admin/admin-consignments.js';

const TABS = ['products', 'orders', 'consignments', 'ofertas', 'categories', 'posters'];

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

initAdminAuth({
  onLogin: () => {
    loadProducts();
    loadOfertas();
    loadOrders();
    loadConsignments();
    setupPrintPoster('precios');
  },
  onLogout: () => {
    // Session reset if needed
  }
});
