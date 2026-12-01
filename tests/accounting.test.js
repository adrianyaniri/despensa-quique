import test from 'node:test';
import assert from 'node:assert/strict';

import {
  toArgentinaDateKey,
  isDateKeyInPeriod,
  computeAccountingSummary,
  buildAccountingExportRows
} from '../src/utils/accounting.js';
import {
  normalizePaymentMethod,
  extractOrderRefTag,
  resolveLinkedOrderStatus
} from '../src/services/consignments.service.js';

test('toArgentinaDateKey converts UTC timestamps across midnight into Argentina local calendar day', () => {
  // 2026-05-02 01:30 UTC is 2026-05-01 22:30 in Argentina (UTC-3)
  assert.equal(toArgentinaDateKey('2026-05-02T01:30:00.000Z'), '2026-05-01');
  assert.equal(toArgentinaDateKey('2026-05-15'), '2026-05-15');
  assert.equal(toArgentinaDateKey(''), '');
});

test('isDateKeyInPeriod filters hoy, 7d, mes, mes_anterior, and todo accurately', () => {
  const now = new Date('2026-05-10T15:00:00-03:00');

  assert.equal(isDateKeyInPeriod('2026-05-10', 'hoy', now), true);
  assert.equal(isDateKeyInPeriod('2026-05-09', 'hoy', now), false);

  assert.equal(isDateKeyInPeriod('2026-05-04', '7d', now), true);
  assert.equal(isDateKeyInPeriod('2026-05-03', '7d', now), false);

  assert.equal(isDateKeyInPeriod('2026-05-01', 'mes', now), true);
  assert.equal(isDateKeyInPeriod('2026-04-30', 'mes', now), false);

  assert.equal(isDateKeyInPeriod('2026-04-12', 'mes_anterior', now), true);
  assert.equal(isDateKeyInPeriod('2026-05-01', 'mes_anterior', now), false);

  assert.equal(isDateKeyInPeriod('2025-12-20', 'todo', now), true);
});

test('computeAccountingSummary avoids double counting linked salon orders and uses liquidado_at paid date', () => {
  const now = new Date('2026-05-15T12:00:00-03:00');

  const orders = [
    // Direct tienda order delivered this month in efectivo
    {
      id: 'ord-tienda-1',
      canal: 'tienda',
      cliente_nombre: 'Juan Pérez',
      medio_pago: 'efectivo',
      total: 12000,
      estado: 'entregado',
      created_at: '2026-05-10T14:00:00-03:00'
    },
    // Salon order linked to a consignment -> must NOT double-count here
    {
      id: 'ord-salon-9999',
      canal: 'eventos',
      cliente_nombre: 'Salón Los Pinos',
      medio_pago: 'transferencia',
      total: 100000,
      estado: 'entregado',
      created_at: '2026-04-28T16:00:00-03:00'
    },
    // Active pending order
    {
      id: 'ord-tienda-2',
      canal: 'ofertas',
      cliente_nombre: 'Ana Gómez',
      medio_pago: 'transferencia',
      total: 8500,
      estado: 'nuevo',
      created_at: '2026-05-15T10:00:00-03:00'
    },
    // Cancelled order -> never counts
    {
      id: 'ord-cancel',
      canal: 'tienda',
      cliente_nombre: 'Cancelado',
      medio_pago: 'efectivo',
      total: 50000,
      estado: 'cancelado',
      created_at: '2026-05-15T09:00:00-03:00'
    }
  ];

  const consignments = [
    // Event happened in April, but liquidated (paid) in May -> counts in May with net consumed total (80,000)
    {
      id: 'consig-1',
      salon_nombre: 'Salón Los Pinos',
      fecha_evento: '2026-04-29',
      estado: 'liquidado',
      medio_pago: 'transferencia',
      liquidado_at: '2026-05-03T18:00:00-03:00',
      notas: 'Pago: Transferencia / Alias · [Pedido #ord-salo]',
      items: [
        { nombre: 'Fernet', precio_unitario: 10000, entregados: 10, devueltos: 2 }
      ]
    },
    // Open consignment still pending settlement
    {
      id: 'consig-open',
      salon_nombre: 'Salón Norte',
      fecha_evento: '2026-05-16',
      estado: 'entregado',
      items: [
        { nombre: 'Cerveza', precio_unitario: 5000, entregados: 10, devueltos: 0 }
      ]
    },
    // Cancelled consignment -> excluded
    {
      id: 'consig-cancel',
      salon_nombre: 'Salón Cancelado',
      estado: 'cancelado',
      items: [
        { nombre: 'Hielo', precio_unitario: 3000, entregados: 5, devueltos: 0 }
      ]
    }
  ];

  const summary = computeAccountingSummary({ orders, consignments, period: 'mes', now });

  assert.equal(summary.ordersCollectedCount, 1);
  assert.equal(summary.ordersCollectedTotal, 12000);
  assert.equal(summary.consignmentsCollectedCount, 1);
  assert.equal(summary.consignmentsCollectedTotal, 80000);
  assert.equal(summary.collectedTotal, 92000);
  assert.equal(summary.collectedCount, 2);
  assert.equal(summary.averageTicket, 46000);

  // Payment method breakdown
  assert.equal(summary.byPaymentMethod.efectivo.total, 12000);
  assert.equal(summary.byPaymentMethod.transferencia.total, 80000);
  assert.equal(summary.byPaymentMethod.sin_especificar.total, 0);

  // Pending receivables: active order ($8,500) + open consignment ($50,000)
  assert.equal(summary.pendingOrdersTotal, 8500);
  assert.equal(summary.pendingConsignmentsTotal, 50000);
  assert.equal(summary.pendingTotal, 58500);

  // Global counters for dashboard cards
  assert.equal(summary.totals.ordersCount, 4);
  assert.equal(summary.totals.ordersPendingCount, 1);
  assert.equal(summary.totals.ordersTodayCount, 1);
  assert.equal(summary.totals.ordersTodayTotal, 8500);
  assert.equal(summary.totals.consignmentsCount, 3);
  assert.equal(summary.totals.consignmentsOpenCount, 1);
  assert.equal(summary.totals.consignmentsLiquidatedCount, 1);

  const exportRows = buildAccountingExportRows(summary.movements);
  assert.equal(exportRows.length, 2);
  assert.deepEqual(exportRows[0], {
    Fecha: '2026-05-10',
    Origen: 'Pedido Tienda',
    'Cliente / Salón': 'Juan Pérez',
    'Medio de pago': 'Efectivo',
    'Monto ($)': 12000
  });
});

test('normalizePaymentMethod infers payment method from direct value or legacy notes', () => {
  assert.equal(normalizePaymentMethod('efectivo'), 'efectivo');
  assert.equal(normalizePaymentMethod('Transferencia / Alias'), 'transferencia');
  assert.equal(normalizePaymentMethod(null, 'Dir: Av. Siempreviva · Pago: Efectivo · [Pedido #abc]'), 'efectivo');
  assert.equal(normalizePaymentMethod('', 'Pago: Transferencia / Alias'), 'transferencia');
  assert.equal(normalizePaymentMethod('', 'Sin notas de pago'), null);
});

test('extractOrderRefTag and resolveLinkedOrderStatus sync consignment states back to orders', () => {
  assert.equal(extractOrderRefTag('Pago: Efectivo · [Pedido #ab12cd34]'), '[pedido #ab12cd34]');
  assert.equal(extractOrderRefTag('Sin tag'), '');

  assert.equal(resolveLinkedOrderStatus('nuevo', 'pendiente'), 'preparando');
  assert.equal(resolveLinkedOrderStatus('preparando', 'pendiente'), 'preparando');
  assert.equal(resolveLinkedOrderStatus('nuevo', 'entregado'), 'entregado');
  assert.equal(resolveLinkedOrderStatus('nuevo', 'liquidado'), 'entregado');
  assert.equal(resolveLinkedOrderStatus('preparando', 'cancelado'), 'cancelado');
});

test('computeAccountingSummary excludes salon orders linked to consignments from ordersPendingCount', () => {
  const now = new Date('2026-05-15T12:00:00-03:00');
  const summary = computeAccountingSummary({
    orders: [
      {
        id: 'sal-12345678',
        canal: 'eventos',
        cliente_nombre: 'Salón Verde',
        estado: 'nuevo',
        total: 40000,
        created_at: '2026-05-14T15:00:00-03:00'
      }
    ],
    consignments: [
      {
        id: 'consig-v',
        salon_nombre: 'Salón Verde',
        estado: 'liquidado',
        liquidado_at: '2026-05-15T10:00:00-03:00',
        notas: '[Pedido #sal-1234]',
        items: [{ nombre: 'Gaseosa', precio_unitario: 2000, entregados: 10, devueltos: 0 }]
      }
    ],
    period: 'mes',
    now
  });

  assert.equal(summary.totals.ordersPendingCount, 0);
  assert.equal(summary.consignmentsCollectedTotal, 20000);
});
