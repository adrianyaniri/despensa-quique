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
import { openUrlSafe, redirectToWhatsApp } from '../src/utils/phone.js';
import { normalizeProduct, getEventProductPrice } from '../src/services/products.service.js';
import {
  parseOfferChannels,
  serializeOfferChannels,
  isOfferVisibleIn
} from '../src/services/offers.service.js';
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

test('multi-channel offers parse, serialize, and filter across ofertas, catalogo, and eventos', () => {
  const now = new Date('2026-11-27T12:00:00Z');

  assert.deepEqual(parseOfferChannels('ambas'), ['ofertas', 'catalogo']);
  assert.deepEqual(parseOfferChannels('todas'), ['ofertas', 'catalogo', 'eventos']);
  assert.deepEqual(parseOfferChannels('eventos,ofertas'), ['ofertas', 'eventos']);

  assert.equal(serializeOfferChannels(['ofertas', 'catalogo']), 'ambas');
  assert.equal(serializeOfferChannels(['ofertas', 'catalogo', 'eventos']), 'todas');
  assert.equal(serializeOfferChannels(['eventos', 'ofertas']), 'ofertas,eventos');

  const packSalonYWeb = {
    id: 'pack-6-latas',
    titulo: 'Pack 6 latas cerveza',
    precio_oferta: 11000,
    activo: true,
    visibilidad: 'ofertas,eventos'
  };
  assert.equal(isOfferVisibleIn(packSalonYWeb, 'ofertas', now), true);
  assert.equal(isOfferVisibleIn(packSalonYWeb, 'eventos', now), true);
  assert.equal(isOfferVisibleIn(packSalonYWeb, 'catalogo', now), false);

  const packTodas = {
    id: 'pack-todas',
    titulo: 'Pack Fernet + 2 Cocas',
    precio_oferta: 22000,
    activo: true,
    visibilidad: 'todas'
  };
  assert.equal(isOfferVisibleIn(packTodas, 'ofertas', now), true);
  assert.equal(isOfferVisibleIn(packTodas, 'catalogo', now), true);
  assert.equal(isOfferVisibleIn(packTodas, 'eventos', now), true);
});

test('normalizeProduct assigns salon_modalidad and buildOrderMessage distinguishes consignacion vs directa', () => {
  const bebidaSalon = normalizeProduct({
    id: 'coca-2250',
    nombre: 'Coca Cola 2.25 L',
    categoria: 'Bebidas',
    precio: 5500,
    apto_consignacion: true
  });
  assert.equal(bebidaSalon.salon_modalidad, 'consignacion');

  const picadaSalon = normalizeProduct({
    id: 'picada-clasica',
    nombre: 'Picada Clásica',
    categoria: 'Picadas',
    precio: 24000,
    apto_consignacion: true
  });
  assert.equal(picadaSalon.salon_modalidad, 'directa');

  const ocultoSalon = normalizeProduct({
    id: 'yerba-1kg',
    nombre: 'Yerba 1 kg',
    categoria: 'Almacén',
    precio: 4500,
    salon_modalidad: 'none'
  });
  assert.equal(ocultoSalon.salon_modalidad, 'none');
  assert.equal(ocultoSalon.apto_consignacion, false);

  const mixedMsg = buildOrderMessage(
    [
      { id: 'coca-2250', title: 'Coca Cola 2.25 L', price: 5500, unit: 'c/u', qty: 10, salonMode: 'consignacion' },
      { id: 'picada-clasica', title: 'Picada Clásica', price: 24000, unit: 'c/u', qty: 2, salonMode: 'directa' },
      { id: 'oferta:pack-6', title: 'Pack 6 Latas', price: 11000, unit: 'c/u', qty: 3, salonMode: 'oferta' }
    ],
    {
      mode: 'eventos',
      customerData: { name: 'Salón Sur', eventDate: '2026-12-20', payment: 'transferencia' }
    }
  );
  assert.match(mixedMsg, /\[a consignación\]/);
  assert.match(mixedMsg, /\[venta directa, sin consignación\]/);
  assert.match(mixedMsg, /\[pack\/promo\]/);
  assert.match(mixedMsg, /Mixto: consignación y venta directa/);

  const sameDayMsg = buildOrderMessage(
    [{ id: 'coca-2250', title: 'Coca Cola 2.25 L', price: 5500, unit: 'c/u', qty: 6, salonMode: 'consignacion' }],
    { mode: 'eventos', customerData: { name: 'Salón Centro', eventDate: 'Hoy (2026-12-01)', payment: 'transferencia' } }
  );
  assert.match(sameDayMsg, /Fecha del evento: Hoy \(2026-12-01\)/);

  const undatedMsg = buildOrderMessage(
    [{ id: 'coca-2250', title: 'Coca Cola 2.25 L', price: 5500, unit: 'c/u', qty: 6, salonMode: 'consignacion' }],
    { mode: 'eventos', customerData: { name: 'Salón Centro', eventDate: '', payment: 'efectivo' } }
  );
  assert.doesNotMatch(undatedMsg, /Fecha del evento:/);
});

test('openUrlSafe checks closed stub windows and redirectToWhatsApp navigates directly', () => {
  const prevWindow = globalThis.window;
  try {
    const fakeChild = { opener: { existing: true }, closed: false };
    let openArgs = null;
    let assignedUrl = null;
    const loc = {
      href: 'https://despensa.test/eventos',
      assign: (u) => {
        assignedUrl = u;
        loc.href = u;
      }
    };

    globalThis.window = {
      open: (...args) => {
        openArgs = args;
        return fakeChild;
      },
      location: loc
    };

    assert.equal(openUrlSafe('https://wa.me/5491100000000?text=hola'), true);
    assert.deepEqual(openArgs, ['https://wa.me/5491100000000?text=hola', '_blank']);
    assert.equal(fakeChild.opener, null);
    assert.equal(loc.href, 'https://despensa.test/eventos');

    globalThis.window.open = () => ({ closed: true });
    assert.equal(openUrlSafe('https://wa.me/5491100000000?text=closed'), false);
    assert.equal(loc.href, 'https://wa.me/5491100000000?text=closed');

    globalThis.window.open = () => null;
    assert.equal(openUrlSafe('https://wa.me/5491100000000?text=blocked'), false);
    assert.equal(loc.href, 'https://wa.me/5491100000000?text=blocked');

    redirectToWhatsApp('https://wa.me/5491100000000?text=direct');
    assert.equal(assignedUrl, 'https://wa.me/5491100000000?text=direct');
  } finally {
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  }
});
