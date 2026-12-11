import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

function setup({ confirmed = true, result = { data: { id: 'a1' }, error: null } } = {}) {
  const buttons = {};
  const card = {
    innerHTML: '',
    querySelector(selector) {
      if (!this.innerHTML.includes(selector.slice(1, -1))) return null;
      return buttons[selector] ||= {
        addEventListener(_event, handler) { this.click = handler; }
      };
    }
  };
  const list = { innerHTML: '', appendChild() {} };
  const deleted = [];
  const alerts = [];
  const state = { attractions: [{ id: 'a1', name: 'Falls', category: '', description: '', fee: '', duration: '' }] };
  const window = { confirm: () => confirmed, alert: (message) => alerts.push(message) };
  const context = vm.createContext({
    window, appState: state, USE_SUPABASE: true,
    document: {
      getElementById: () => list,
      createElement: () => card
    },
    escapeHtml: String,
    supabaseClient: {
      from(table) {
        return { delete: () => ({
          eq(_column, id) { deleted.push({ table, id }); return this; },
          select() { return this; },
          async maybeSingle() { return result; }
        }) };
      }
    },
    writeLocalAttractions: () => {},
    renderApp: async () => {}
  });
  vm.runInContext(readFileSync(new URL('./attractions.js', import.meta.url), 'utf8'), context);
  window.AdminAttractionsFeature.renderList(state);
  return { buttons, deleted, alerts, context, card };
}

test('municipal admin deletes only the selected attraction after confirmation', async () => {
  const harness = setup();
  assert.match(harness.card.innerHTML, /data-delete-attraction/);
  await harness.buttons['[data-delete-attraction]'].click();
  assert.deepEqual(harness.deleted, [{ table: 'attractions', id: 'a1' }]);
  assert.equal(harness.context.appState.attractions.length, 0);
});

test('cancelled or rejected deletion keeps the attraction visible', async () => {
  for (const options of [{ confirmed: false }, { result: { data: null, error: new Error('Permission denied') } }, { result: { data: null, error: null } }]) {
    const harness = setup(options);
    await harness.buttons['[data-delete-attraction]'].click();
    assert.equal(harness.context.appState.attractions.length, 1);
    if (options.confirmed === false) assert.equal(harness.deleted.length, 0);
    else assert.equal(harness.alerts.length, 1);
  }
});

test('admin attraction form offers the categories used by tourists', () => {
  const elements = new Map();
  const element = (id) => {
    if (!elements.has(id)) elements.set(id, {
      id, value: '', dataset: {}, addEventListener() {}, appendChild() {},
      set innerHTML(value) { this.html = value; },
      get innerHTML() { return this.html || ''; }
    });
    return elements.get(id);
  };
  const map = { setView() { return this; }, on() {}, removeLayer() {} };
  const context = vm.createContext({
    window: {
      ATTRACTION_CATEGORIES: ['Adventure', 'Hiking', 'Camping', 'Historical', 'Falls'],
      L: {
        map: () => map,
        tileLayer: () => ({ addTo() {} })
      },
      AdminTransportFeature: { loadOptions() {} },
      setTimeout() {}
    },
    document: {
      getElementById: element,
      createElement: (tag) => ({ tag, appendChild() {} }),
      querySelector: () => null
    },
    escapeHtml: String,
    renderAttractionPhotoList() {},
    getAttractionCoords: () => [14.73, 121.15]
  });
  vm.runInContext(readFileSync(new URL('./attractions.js', import.meta.url), 'utf8'), context);
  context.window.AdminAttractionsFeature.renderMap({ attractions: [] });
  assert.match(element('attraction-category').innerHTML, /Adventure/);
  assert.match(element('attraction-category').innerHTML, /Hiking/);
  assert.match(element('attraction-category').innerHTML, /Camping/);
  assert.match(element('attraction-category').innerHTML, /Historical/);
  assert.match(element('attraction-category').innerHTML, /Falls/);
});

test('manual coordinates save and synchronize with the map picker', async () => {
  const elements = new Map();
  const element = (id) => {
    if (!elements.has(id)) elements.set(id, {
      id, value: '', textContent: '', dataset: {}, listeners: {},
      addEventListener(event, handler) { this.listeners[event] = handler; },
      appendChild() {},
      scrollIntoView() {},
      reset() {}
    });
    return elements.get(id);
  };
  const markers = [];
  let saved;
  const alerts = [];
  const map = {
    setView(coords) { this.center = coords; return this; },
    on(event, handler) { this[event] = handler; },
    removeLayer() {},
    invalidateSize() {}
  };
  const context = vm.createContext({
    window: {
      L: {
        map: () => map,
        tileLayer: () => ({ addTo() {} }),
        marker: (coords) => {
          markers.push(Array.from(coords));
          return { addTo() { return this; }, bindTooltip() {} };
        }
      },
      AdminTransportFeature: { loadOptions() {} },
      alert: (message) => alerts.push(message),
      setTimeout() {}
    },
    document: {
      getElementById: element,
      createElement: () => ({ appendChild() {} }),
      querySelector: () => null
    },
    escapeHtml: String,
    renderAttractionPhotoList() {},
    getAttractionCoords: () => [14.73, 121.15],
    FormData: class {
      get(name) {
        if (name === 'positionX') return element('attraction-position-x').value;
        if (name === 'positionY') return element('attraction-position-y').value;
        return '';
      }
    },
    collectAttractionPhotos: async () => [],
    updateState: async (update) => { saved = update({ attractions: [] }).attractions[0]; }
  });
  context.window.AdminTransportFeature.readOptions = () => [];
  vm.runInContext(readFileSync(new URL('./attractions.js', import.meta.url), 'utf8'), context);
  context.window.AdminAttractionsFeature.renderMap({ attractions: [] });
  const lat = element('attraction-position-x');
  const lng = element('attraction-position-y');
  lat.value = '14.73';
  lng.value = '121.15';
  lat.listeners.input();
  assert.match(element('attraction-position').textContent, /14\.73.*121\.15/);
  element('new-attraction-btn').listeners.click();
  assert.deepEqual(markers.at(-1), [14.73, 121.15]);
  lat.value = '91';
  element('new-attraction-btn').listeners.click();
  assert.equal(element('confirm-pin-location').disabled, true);
  assert.equal(markers.length, 1);
  map.click({ latlng: { lat: 14.8, lng: 121.2 } });
  element('confirm-pin-location').listeners.click();
  assert.equal(lat.value, '14.800000');
  assert.equal(lng.value, '121.200000');
  assert.match(element('attraction-position').textContent, /14\.8000.*121\.2000/);
  lat.value = '0';
  lng.value = '0';
  await element('add-attraction-form').listeners.submit({ preventDefault() {} });
  assert.deepEqual(Array.from(saved.coords), [0, 0]);
  saved = null;
  lat.value = '91';
  lng.value = '121';
  await element('add-attraction-form').listeners.submit({ preventDefault() {} });
  assert.equal(saved, null);
  assert.equal(alerts.length, 1);
});
