import test from 'node:test';
import assert from 'node:assert/strict';

import {
  recordWhatsAppOrder,
  fetchOrders,
  isOrderAlreadyInRemote,
  resetOrderSyncState
} from '../src/services/orders.service.js';

const LOCAL_KEY = 'quique_pedidos_local_v1';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
    clear() {
      map.clear();
    }
  };
}

function setupCleanEnv() {
  globalThis.localStorage = createMemoryStorage();
  resetOrderSyncState();
}

const sampleOrder = {
  canal: 'eventos',
  cliente_nombre: 'Salón Los Pinos',
  modalidad_entrega: 'consignacion',
  direccion: 'Av. Rivadavia 123',
  medio_pago: 'transferencia',
  items: [
    { id: 'p1', title: 'Fernet Branca 750ml', qty: 6, price: 15000 }
  ],
  total: 90000
};

test('recordWhatsAppOrder posts to remote before local cache and deduplicates rapid repeats', async () => {
  setupCleanEnv();
  let postCount = 0;
  let storageDuringPost = null;

  const res1 = await recordWhatsAppOrder(sampleOrder, {
    postOrder: async () => {
      postCount += 1;
      storageDuringPost = globalThis.localStorage.getItem(LOCAL_KEY);
      return { success: true };
    }
  });

  assert.equal(res1.success, true);
  assert.equal(postCount, 1);
  // localStorage must NOT contain `_pendingSync: true` while the POST is in flight
  assert.equal(storageDuringPost, null);

  const cached = JSON.parse(globalThis.localStorage.getItem(LOCAL_KEY) || '[]');
  assert.equal(cached.length, 1);
  assert.equal(cached[0]._pendingSync, undefined);

  // Immediate duplicate click/call within 4s must be deduplicated
  const res2 = await recordWhatsAppOrder(sampleOrder, {
    postOrder: async () => {
      postCount += 1;
      return { success: true };
    }
  });
  assert.equal(res2.deduplicated, true);
  assert.equal(postCount, 1);
});

test('recordWhatsAppOrder marks _pendingSync only when remote insert fails', async () => {
  setupCleanEnv();

  const res = await recordWhatsAppOrder(sampleOrder, {
    postOrder: async () => ({ success: false })
  });

  assert.equal(res.success, false);
  const cached = JSON.parse(globalThis.localStorage.getItem(LOCAL_KEY) || '[]');
  assert.equal(cached.length, 1);
  assert.equal(cached[0]._pendingSync, true);
});

test('fetchOrders drops matching _pendingSync entries already present in remote without re-posting', async () => {
  setupCleanEnv();
  const createdAt = '2026-12-01T18:00:00.000Z';

  globalThis.localStorage.setItem(LOCAL_KEY, JSON.stringify([
    { id: 'local-1', ...sampleOrder, _pendingSync: true, created_at: createdAt }
  ]));

  let rePostCalls = 0;
  const remoteRow = { id: 'uuid-real-1', ...sampleOrder, estado: 'nuevo', created_at: '2026-12-01T18:00:02.000Z' };

  const result = await fetchOrders({
    nowMs: Date.parse('2026-12-01T18:01:00.000Z'),
    fetchRemote: async () => ({ data: [remoteRow], missingTable: false }),
    postOrder: async () => {
      rePostCalls += 1;
      return { success: true };
    }
  });

  assert.equal(rePostCalls, 0);
  assert.equal(result.orders.length, 1);
  assert.equal(result.orders[0].id, 'uuid-real-1');
});

test('fetchOrders skips retrying pending orders inside 5s grace window and retries genuinely stale ones once', async () => {
  setupCleanEnv();
  const pendingTime = '2026-12-01T18:00:00.000Z';

  globalThis.localStorage.setItem(LOCAL_KEY, JSON.stringify([
    { id: 'local-2', ...sampleOrder, _pendingSync: true, created_at: pendingTime }
  ]));

  let postCalls = 0;
  // 2 seconds later: still inside 5s grace window -> should NOT post yet
  const duringGrace = await fetchOrders({
    nowMs: Date.parse('2026-12-01T18:00:02.000Z'),
    fetchRemote: async () => ({ data: [], missingTable: false }),
    postOrder: async () => {
      postCalls += 1;
      return { success: true };
    }
  });
  assert.equal(postCalls, 0);
  assert.equal(duringGrace.orders.length, 1);
  assert.equal(duringGrace.orders[0]._pendingSync, true);

  // 10 seconds later: past grace window and absent in remote -> retries once and refreshes remote
  const syncedRemote = { id: 'uuid-real-2', ...sampleOrder, estado: 'nuevo', created_at: pendingTime };
  const afterGrace = await fetchOrders({
    nowMs: Date.parse('2026-12-01T18:00:10.000Z'),
    fetchRemote: async () => ({ data: postCalls === 0 ? [] : [syncedRemote], missingTable: false }),
    postOrder: async () => {
      postCalls += 1;
      return { success: true };
    }
  });

  assert.equal(postCalls, 1);
  assert.equal(afterGrace.orders.length, 1);
  assert.equal(afterGrace.orders[0].id, 'uuid-real-2');
  assert.equal(isOrderAlreadyInRemote(duringGrace.orders[0], afterGrace.orders), true);
});

test('concurrent fetchOrders calls share the same in-flight promise and execute only once', async () => {
  setupCleanEnv();
  let remoteCalls = 0;
  const fetchRemote = async () => {
    remoteCalls += 1;
    await new Promise(resolve => setTimeout(resolve, 15));
    return {
      data: [{ id: 'uuid-1', ...sampleOrder, estado: 'nuevo', created_at: '2026-12-01T18:00:00.000Z' }],
      missingTable: false
    };
  };

  const p1 = fetchOrders({ fetchRemote });
  const p2 = fetchOrders({ fetchRemote });
  assert.equal(p1, p2);
  const [r1, r2] = await Promise.all([p1, p2]);
  assert.equal(r1, r2);
  assert.equal(remoteCalls, 1);
});
