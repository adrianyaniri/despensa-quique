import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CartStore,
  getOfferCartId,
  formatGrams,
  getItemSubtotal,
  cartStore,
  eventosCartStore
} from '../src/state/cart.state.js';
import { buildOrderMessage } from '../src/services/whatsapp.service.js';
import { normalizeProduct, getEventProductPrice } from '../src/services/products.service.js';
import { getStoreOpenStatus } from '../src/utils/hours.js';
import { groupStoreCategories, selectFeaturedOffers } from '../src/landing.js';

function createMemoryStorage() {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k)
  };
}

test('CartStore persists items, isolates channels, and handles kg weight items', () => {
  const storage = createMemoryStorage();
  const storeA = new CartStore({
    storageKey: 'test_tienda_cart',
    lastOrderKey: 'test_tienda_last',
    storage
  });
  const storeB = new CartStore({
    storageKey: 'test_eventos_cart',
    lastOrderKey: 'test_eventos_last',
    storage
  });

  // Weight item: 250g of $12.000/kg = $3.000, counts as 1 product line
  assert.equal(storeA.addWeightItem({ id: 'jamon', title: 'Jamón Cocido', price: 12000 }, 250), true);
  assert.equal(storeA.getTotalCount(), 1);
  assert.equal(storeA.getTotalPrice(), 3000);
  assert.equal(formatGrams(250), '250 g');
  assert.equal(formatGrams(1000), '1 kg');

  // Increment adds 100g -> 350g = $4.200
  assert.equal(storeA.increment('jamon'), true);
  assert.equal(storeA.getItem('jamon').grams, 350);
  assert.equal(getItemSubtotal(storeA.getItem('jamon')), 4200);

  // Decrement below 100g removes weight item
  storeA.decrement('jamon'); // 250g
  storeA.decrement('jamon'); // 150g
  storeA.decrement('jamon'); // 50g -> removed
  assert.equal(storeA.getItem('jamon'), null);

  // Unit + offer persistence across reloads
  const offerId = getOfferCartId('combo-fernet');
  storeA.addItem({ id: offerId, title: 'Combo Fernet', price: 25000, maxStock: 3 }, 2);
  storeB.addItem({ id: 'coca-2250', title: 'Coca 2.25L', price: 4800 }, 5);

  const reloadedA = new CartStore({
    storageKey: 'test_tienda_cart',
    lastOrderKey: 'test_tienda_last',
    storage
  });
  assert.equal(reloadedA.getQuantity(offerId), 2);
  assert.equal(reloadedA.getQuantity('coca-2250'), 0);
  assert.equal(storeB.getQuantity(offerId), 0);

  // Archive & restore last order
  reloadedA.archiveOrder({ name: 'Ana Gómez', fulfillment: 'envio', address: 'Roca 450' });
  assert.equal(reloadedA.getTotalCount(), 0);
  assert.ok(reloadedA.getLastOrder());
  assert.equal(reloadedA.restoreLastOrder(), true);
  assert.equal(reloadedA.getQuantity(offerId), 2);

  assert.notEqual(cartStore.storageKey, eventosCartStore.storageKey);
});

test('buildOrderMessage formats tienda retiro/envio with kg items and eventos consignment', () => {
  const items = [
    { id: 'coca', title: 'Coca Cola 2.25 L', price: 5500, unit: 'c/u', qty: 2 },
    { id: 'queso', title: 'Queso Tybo', price: 10000, unit: 'kg', grams: 300, qty: 1 }
  ];

  const pickupMsg = buildOrderMessage(items, {
    mode: 'tienda',
    customerData: { name: 'Lucía', fulfillment: 'retiro', payment: 'efectivo' }
  });
  assert.match(pickupMsg, /2x Coca Cola 2\.25 L/);
  assert.match(pickupMsg, /300 g Queso Tybo/);
  assert.match(pickupMsg, /Entrega: Retiro en local/);
  assert.match(pickupMsg, /Pago: Efectivo/);
  assert.match(pickupMsg, /14\.000/);

  const deliveryMsg = buildOrderMessage(items, {
    mode: 'tienda',
    customerData: { name: 'Lucía', fulfillment: 'envio', address: 'Gibraltar 1200', payment: 'transferencia' }
  });
  assert.match(deliveryMsg, /Entrega: Envío a domicilio/);
  assert.match(deliveryMsg, /Dirección: Gibraltar 1200/);
  assert.doesNotMatch(deliveryMsg, /Retiro en local/);

  const eventMsg = buildOrderMessage(items, {
    mode: 'eventos',
    customerData: {
      name: 'Salón Los Pinos',
      eventDate: '2026-12-12',
      address: 'Vergara 800',
      payment: 'transferencia',
      notes: 'Entregar 18hs'
    }
  });
  assert.match(eventMsg, /Salón \/ Evento/i);
  assert.match(eventMsg, /consignación/i);
  assert.match(eventMsg, /Salón \/ Organizador: Salón Los Pinos/);
  assert.match(eventMsg, /Fecha del evento: 2026-12-12/);
});

test('normalizeProduct and getEventProductPrice preserve dual-channel rules', () => {
  const legacyEventProd = normalizeProduct({
    id: 'coca-ret',
    nombre: 'Coca retornable',
    precio: 3500,
    mostrar_en_precios: true
  });
  assert.equal(legacyEventProd.visible_tienda, true);
  assert.equal(legacyEventProd.apto_consignacion, true);
  assert.equal(getEventProductPrice(legacyEventProd), 3500);

  const retailOnlyProd = normalizeProduct({
    id: 'salame',
    nombre: 'Salame Milán',
    precio: 14000,
    unidad: 'kg',
    mostrar_en_precios: false
  });
  assert.equal(retailOnlyProd.visible_tienda, true);
  assert.equal(retailOnlyProd.apto_consignacion, false);
  assert.equal(retailOnlyProd.unidad, 'kg');

  const discountedSalonProd = normalizeProduct({
    id: 'heineken-1000',
    nombre: 'Heineken 1 L',
    precio: 5900,
    visible_tienda: true,
    apto_consignacion: true,
    precio_consignacion: 5200
  });
  assert.equal(getEventProductPrice(discountedSalonProd), 5200);
});

test('getStoreOpenStatus computes Argentina opening hours accurately', () => {
  // Monday 10:30 ART (UTC-3 -> 13:30 UTC) in summer (Nov) -> Open
  const monMorning = getStoreOpenStatus(new Date('2026-11-23T13:30:00Z'));
  assert.equal(monMorning.isOpen, true);
  assert.equal(monMorning.season, 'summer');

  // Monday 15:30 ART (18:30 UTC) -> Siesta closed, opens 17:30 in summer
  const monSiestaSummer = getStoreOpenStatus(new Date('2026-11-23T18:30:00Z'));
  assert.equal(monSiestaSummer.isOpen, false);
  assert.match(monSiestaSummer.label, /17:30/);

  // Wednesday 21:45 ART in winter (July: 2026-07-15T00:45Z is Tue 21:45 ART) -> Closed in winter (21:30 close)
  const tueNightWinter = getStoreOpenStatus(new Date('2026-07-15T00:45:00Z'));
  assert.equal(tueNightWinter.season, 'winter');
  assert.equal(tueNightWinter.isOpen, false);

  // Sunday 11:00 ART (2026-11-22T14:00Z) -> Closed on Sunday
  const sunMorning = getStoreOpenStatus(new Date('2026-11-22T14:00:00Z'));
  assert.equal(sunMorning.isOpen, false);
  assert.match(sunMorning.label, /lunes/i);
});

test('groupStoreCategories summarizes live store categories with minPrice and sample items', () => {
  const products = [
    { id: '1', nombre: 'Heineken 1 L', categoria: 'Cervezas', precio: 5900, unidad: 'c/u', disponible: true, visible_tienda: true },
    { id: '2', nombre: 'Brahma 473 ml', categoria: 'Cervezas', precio: 2300, unidad: 'c/u', disponible: true, visible_tienda: true },
    { id: '3', nombre: 'Jamón Cocido', categoria: 'Fiambres', precio: 14500, unidad: 'kg', disponible: true, visible_tienda: true },
    { id: '4', nombre: 'Agotado', categoria: 'Cervezas', precio: 1000, unidad: 'c/u', disponible: false, visible_tienda: true }
  ];

  const groups = groupStoreCategories(products);
  assert.equal(groups.length, 2);

  const cervezas = groups.find(g => g.category === 'Cervezas');
  assert.ok(cervezas);
  assert.equal(cervezas.totalCount, 3);
  assert.equal(cervezas.availableCount, 2);
  assert.equal(cervezas.minPrice, 2300);
  assert.ok(cervezas.samples.includes('Heineken 1 L'));

  const fiambres = groups.find(g => g.category === 'Fiambres');
  assert.ok(fiambres);
  assert.equal(fiambres.minPrice, 14500);
  assert.equal(fiambres.hasKg, true);
});

test('selectFeaturedOffers filters active visible offers and caps to requested limit', () => {
  const now = new Date('2026-11-27T12:00:00Z');
  const offers = [
    { id: 'a', titulo: 'Oferta 1', precio_oferta: 5000, activo: true, visibilidad: 'ambas' },
    { id: 'b', titulo: 'Expirada', precio_oferta: 4000, activo: true, vigencia_hasta: '2026-11-20T00:00:00Z' },
    { id: 'c', titulo: 'Inactiva', precio_oferta: 3000, activo: false },
    { id: 'd', titulo: 'Oferta 2', precio_oferta: 8000, activo: true, visibilidad: 'ofertas' },
    { id: 'e', titulo: 'Oferta 3', precio_oferta: 9000, activo: true, visibilidad: 'catalogo' },
    { id: 'f', titulo: 'Oferta 4', precio_oferta: 10000, activo: true, visibilidad: 'ambas' }
  ];

  const featured = selectFeaturedOffers(offers, 3, now);
  assert.equal(featured.length, 3);
  assert.deepEqual(featured.map(o => o.id), ['a', 'd', 'e']);
});
