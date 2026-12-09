import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

test('barangay pages do not load the booking location module', () => {
  for (const platform of ['mobile', 'desktop']) {
    const html = readFileSync(new URL(`../../../apps/${platform}/barangay-admin.html`, import.meta.url), 'utf8');
    assert.doesNotMatch(html, /booking-location-pinner/);
  }
});

test('an assigned barangay loads selectors, attractions and local bookings together', async () => {
  const callbacks = [];
  const elements = new Map();
  const handlers = {};
  const submissions = [];
  const getElementById = (id) => {
    if (!elements.has(id)) elements.set(id, {
      hidden: true, textContent: '', innerHTML: '', value: '', dataset: {},
      addEventListener(event, handler) { handlers[`${id}:${event}`] = handler; },
      querySelectorAll: () => [], reset() {}
    });
    return elements.get(id);
  };
  const data = {
    barangay_admin_assignments: [{ barangay_id: 'san-rafael' }],
    barangays: [{ id: 'san-rafael', name: 'San Rafael' }],
    bookings: [
      { id: 'local', barangay_id: 'san-rafael', status: 'Pending', travelerName: 'Local visitor' },
      { id: 'other', barangay_id: 'other', status: 'Pending', travelerName: 'Other visitor' }
    ],
    attractions: [{ id: 'falls', barangay_id: 'san-rafael', name: 'Local falls' }],
    guides: [], resort_submissions: [], attraction_submissions: [], shop_submissions: []
  };
  const context = vm.createContext({
    document: {
      readyState: 'loading', getElementById,
      addEventListener: (_, fn) => callbacks.push(fn),
      body: { insertAdjacentHTML() {} }
    },
    window: { AdminTransportFeature: { loadOptions() {}, readOptions: () => [] } },
    escapeHtml: String, subscribeToRealtimeUpdates() {},
    collectAttractionPhotos: async () => [],
    uploadShopProductPhoto: async () => null,
    getAuthSession: async () => ({ user: { id: 'admin', app_metadata: { role: 'barangay_admin' } } }),
    supabaseClient: {
      from(table) {
        return {
          select() { return this; }, eq() { return this; }, in() { return this; }, order() { return this; },
          insert(payload) { submissions.push({ table, payload }); return Promise.resolve({ error: null }); },
          then(resolve) { resolve({ data: data[table], error: null }); }
        };
      }
    }
  });
  vm.runInContext(readFileSync(new URL('./barangay-admin.js', import.meta.url), 'utf8'), context);
  for (const callback of callbacks) await callback();

  assert.match(getElementById('attraction-area').innerHTML, /San Rafael/);
  assert.match(getElementById('shop-area').innerHTML, /San Rafael/);
  assert.match(getElementById('local-attractions').innerHTML, /Local falls/);
  assert.match(getElementById('barangay-bookings').innerHTML, /Local visitor/);
  assert.doesNotMatch(getElementById('barangay-bookings').innerHTML, /Other visitor/);
  assert.doesNotMatch(
    getElementById('barangay-bookings').innerHTML,
    /Pin Location on Map|data-pin-location|<strong>Location:<\/strong>/
  );

  getElementById('attraction-area').value = 'san-rafael';
  getElementById('shop-area').value = 'san-rafael';
  getElementById('local-attraction-name').value = 'Local falls';
  getElementById('local-attraction-latitude').value = '14.73';
  getElementById('local-attraction-longitude').value = '121.15';
  getElementById('local-shop-name').value = 'Local product';
  getElementById('local-shop-image').files = [];
  await handlers['local-attraction-form:submit']({ preventDefault() {} });
  await handlers['local-shop-form:submit']({ preventDefault() {} });
  assert.deepEqual(submissions.map(({ table, payload }) => [table, payload.barangay_id]), [
    ['attraction_submissions', 'san-rafael'],
    ['shop_submissions', 'san-rafael']
  ]);
  assert.match(getElementById('local-attraction-message').textContent, /submitted for municipal approval/i);
  assert.match(getElementById('local-shop-message').textContent, /submitted for municipal approval/i);
});

test('mobile admin access does not link to the partner portal', () => {
  const html = readFileSync(new URL('../../../apps/mobile/admin-access.html', import.meta.url), 'utf8');
  assert.doesNotMatch(html, /partner-access\.html|Back to Partner Portal/i);
});
