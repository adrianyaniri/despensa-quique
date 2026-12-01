import test from 'node:test';
import assert from 'node:assert/strict';

import {
  applyBulkPercentage,
  calculateMarginInfo,
  parsePriceCell,
  parseSpreadsheetRowsToProducts
} from '../src/utils/pricing.js';
import {
  calculateConsignmentTotals,
  buildConsignmentSummaryText,
  buildConsignmentFromOrder,
  getOrderReferenceTag
} from '../src/services/consignments.service.js';
import { getStoreOpenStatus } from '../src/utils/hours.js';

test('applyBulkPercentage and calculateMarginInfo compute rounded adjustments and margins', () => {
  assert.equal(applyBulkPercentage(3500, 10, 50), 3850);
  assert.equal(applyBulkPercentage(4800, 12, 100), 5400);
  assert.equal(applyBulkPercentage(1000, -15, 50), 850);
  assert.equal(applyBulkPercentage(1234, 10, 1), 1357);

  const margin = calculateMarginInfo(5000, 3500);
  assert.deepEqual(margin, { profit: 1500, marginPct: 30 });
  assert.equal(calculateMarginInfo(5000, 0), null);
});

test('parsePriceCell and parseSpreadsheetRowsToProducts import ODS/XLSX formats cleanly', () => {
  assert.equal(parsePriceCell('$3.500.-'), 3500);
  assert.equal(parsePriceCell('$3500.-'), 3500);
  assert.equal(parsePriceCell('4,500'), 4500);
  assert.equal(parsePriceCell('CERVEZAS'), null);

  const existing = [
    {
      id: 'heineken-1000',
      nombre: 'Heineken 1 L',
      categoria: 'Cervezas',
      precio: 5900,
      unidad: 'c/u',
      disponible: true,
      visible_tienda: true,
      apto_consignacion: true,
      precio_consignacion: null
    }
  ];

  const rows = [
    { PRODUCTOS: 'CERVEZAS', PRECIOS: '' }, // section header -> skipped
    { PRODUCTOS: 'Heineken 1 L', PRECIOS: '$6.200.-' }, // updates existing
    { Producto: 'Jamón Cocido', Categoría: 'Fiambres', Unidad: 'kg', 'Precio ($)': 14500, 'Apto Salones (/eventos)': 'No' }
  ];

  const result = parseSpreadsheetRowsToProducts(rows, existing);
  assert.equal(result.skipped.length, 1);
  assert.equal(result.toUpdate.length, 1);
  assert.equal(result.toUpdate[0].id, 'heineken-1000');
  assert.equal(result.toUpdate[0].precio, 6200);
  assert.equal(result.toUpdate[0].apto_consignacion, true);

  assert.equal(result.toCreate.length, 1);
  assert.equal(result.toCreate[0].nombre, 'Jamón Cocido');
  assert.equal(result.toCreate[0].unidad, 'kg');
  assert.equal(result.toCreate[0].apto_consignacion, false);
});

test('calculateConsignmentTotals clamps returned items and builds settlement summary', () => {
  const totals = calculateConsignmentTotals([
    { id: 'coca', nombre: 'Coca Cola 2.25 L', precio_unitario: 5500, entregados: 10, devueltos: 3 },
    { id: 'fernet', nombre: 'Fernet Branca 750 ml', precio_unitario: 18000, entregados: 2, devueltos: 5 }
  ]);

  assert.equal(totals.items[0].consumidos, 7);
  assert.equal(totals.items[0].subtotalConsumido, 38500);
  assert.equal(totals.items[1].devueltos, 2); // clamped to entregados
  assert.equal(totals.items[1].consumidos, 0);
  assert.equal(totals.totalEstimado, 91000);
  assert.equal(totals.totalConsumido, 38500);

  const summary = buildConsignmentSummaryText({
    salon_nombre: 'Salón Los Pinos',
    fecha_evento: '2026-12-12',
    items: totals.items
  });
  assert.match(summary, /Salón Los Pinos/);
  assert.match(summary, /38\.500/);
});

test('getStoreOpenStatus respects manual force_open and force_closed overrides', () => {
  // Sunday 11:00 ART (normally closed) overridden to force_open
  const sunMorning = new Date('2026-11-22T14:00:00Z');
  const forcedOpen = getStoreOpenStatus(sunMorning, {
    store_status_mode: 'force_open',
    store_notice: 'Feriado abierto hasta las 14 hs'
  });
  assert.equal(forcedOpen.isOpen, true);
  assert.equal(forcedOpen.notice, 'Feriado abierto hasta las 14 hs');

  // Monday 10:30 ART (normally open) overridden to force_closed
  const monMorning = new Date('2026-11-23T13:30:00Z');
  const forcedClosed = getStoreOpenStatus(monMorning, {
    store_status_mode: 'force_closed',
    store_notice: 'Cerrado por trámite hasta las 17 hs'
  });
  assert.equal(forcedClosed.isOpen, false);
  assert.match(forcedClosed.label, /Cerrado/i);
});

test('buildConsignmentFromOrder preserves consignacion vs directa items and disables returns on directa', () => {
  const order = {
    id: '12345678-abcd-ef00',
    canal: 'eventos',
    cliente_nombre: 'Salón Los Pinos',
    modalidad_entrega: 'consignacion',
    fecha_evento: '2026-12-20',
    direccion: 'Vergara 800',
    medio_pago: 'transferencia',
    notas: 'Entregar 19 hs',
    estado: 'entregado',
    items: [
      { id: 'coca', title: 'Coca Cola 2.25 L', price: 5500, unit: 'c/u', qty: 10, salonMode: 'consignacion' },
      { id: 'picada', title: 'Picada Clásica', price: 24000, unit: 'c/u', qty: 2, salonMode: 'directa' },
      { id: 'queso', title: 'Queso Tybo', price: 10000, unit: 'kg', grams: 500, qty: 1, salonMode: 'directa' }
    ]
  };

  const draft = buildConsignmentFromOrder(order);
  assert.equal(draft.salon_nombre, 'Salón Los Pinos');
  assert.equal(draft.estado, 'entregado');
  assert.match(draft.notas, new RegExp(getOrderReferenceTag(order.id).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.equal(draft.items[0].sin_devolucion, false);
  assert.equal(draft.items[1].sin_devolucion, true);
  assert.equal(draft.items[2].nombre, 'Queso Tybo (500 g)');
  assert.equal(draft.items[2].precio_unitario, 5000);

  // Attempt to set returned units on a direct-sale item must clamp to 0
  draft.items[0].devueltos = 4; // 6 consumed * 5500 = 33000
  draft.items[1].devueltos = 2; // ignored because sin_devolucion === true -> 2 * 24000 = 48000
  const totals = calculateConsignmentTotals(draft.items);
  assert.equal(totals.items[0].consumidos, 6);
  assert.equal(totals.items[1].devueltos, 0);
  assert.equal(totals.items[1].consumidos, 2);
  assert.equal(totals.totalConsumido, 33000 + 48000 + 5000);

  const summary = buildConsignmentSummaryText({ ...draft, items: totals.items });
  assert.match(summary, /Coca Cola 2\.25 L: 6 consumidos \(10 entr\. - 4 dev\.\)/);
  assert.match(summary, /Picada Clásica \(venta directa\): 2 × \$24\.000/);
});
