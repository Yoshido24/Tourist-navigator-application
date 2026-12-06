import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

function setup(native = true) {
  const elements = [];
  const events = {};
  const windowEvents = {};
  const pending = [];
  let reloads = 0;
  const historyStates = [];
  const overview = { dataset: { guideTab: 'guide-overview' }, click() {} };
  const schedule = { dataset: { guideTab: 'guide-schedule' }, click() { events.click({ target: { closest: () => schedule } }); } };
  const document = {
    body: { appendChild(element) { elements.push(element); } },
    createElement() {
      return {
        hidden: false, className: '', textContent: '', listeners: {}, dataset: {},
        setAttribute() {},
        addEventListener(type, fn) { this.listeners[type] = fn; }
      };
    },
    addEventListener(type, fn) { events[type] = fn; },
    querySelector(selector) {
      if (selector.includes('.is-active')) return overview;
      if (selector.includes('guide-overview')) return overview;
      if (selector.includes('guide-schedule')) return schedule;
      return null;
    },
    querySelectorAll() { return [overview, schedule]; }
  };
  const window = {
    Capacitor: { isNativePlatform: () => native },
    scrollY: 0,
    location: { reload() { reloads++; } },
    history: {
      state: null,
      replaceState(state) { this.state = state; historyStates.push(state); },
      pushState(state) { this.state = state; historyStates.push(state); }
    },
    confirm: () => true,
    addEventListener(type, fn) { windowEvents[type] = fn; },
    fetch() { return new Promise((resolve, reject) => pending.push({ resolve, reject })); }
  };
  vm.runInNewContext(readFileSync(new URL('./app-activity.js', import.meta.url), 'utf8'), { document, window });
  return { window, document, windowEvents, events, elements, pending, historyStates, overview, schedule, reloads: () => reloads };
}

test('loading remains visible until all requests settle, including failures', async () => {
  const app = setup();
  const first = app.window.AppActivity.fetch('first');
  const second = app.window.AppActivity.fetch('second');
  app.windowEvents.load();
  const loading = app.elements.find((element) => element.className === 'app-loading');
  assert.equal(loading.hidden, false);
  app.pending[0].resolve({ ok: true });
  await first;
  assert.equal(loading.hidden, false);
  app.pending[1].reject(new Error('offline'));
  await assert.rejects(second, /offline/);
  assert.equal(loading.hidden, true);
});

test('native back restores the previously selected dashboard tab', () => {
  const app = setup();
  app.events.DOMContentLoaded();
  app.events.click({ target: { closest: () => app.schedule } });
  assert.equal(app.historyStates.at(-1).partnerTab, 'guide-schedule');
  let restored = false;
  app.overview.click = () => { restored = true; };
  app.windowEvents.popstate({ state: { partnerTab: 'guide-overview' } });
  assert.equal(restored, true);
  assert.equal(app.historyStates.length, 2);
});

test('the native refresh button reloads only after confirmation', () => {
  const app = setup();
  const refresh = app.elements.find((element) => element.className === 'app-refresh');
  app.window.confirm = () => false;
  refresh.listeners.click();
  assert.equal(app.reloads(), 0);
  app.window.confirm = () => true;
  refresh.listeners.click();
  assert.equal(app.reloads(), 1);
});

test('pulling down at the top offers refresh and reloads after confirmation', () => {
  const app = setup();
  const target = { closest: () => null, parentElement: app.document.body };
  let prevented = false;
  const event = (x, y) => ({
    target, touches: [{ clientX: x, clientY: y }], cancelable: true,
    preventDefault() { prevented = true; }
  });
  app.events.touchstart(event(50, 20));
  app.events.touchmove(event(52, 110));
  const indicator = app.elements.find((element) => element.className === 'app-pull-refresh');
  assert.equal(indicator.hidden, false);
  assert.match(indicator.textContent, /release/i);
  assert.equal(prevented, true);
  app.events.touchend({ touches: [] });
  assert.equal(app.reloads(), 1);
  assert.equal(indicator.hidden, true);
});

test('touches in editable or independently scrollable areas do not start a refresh', () => {
  const app = setup();
  app.window.getComputedStyle = () => ({ overflowY: 'auto' });
  const editable = { closest: () => ({}) };
  const nested = {
    closest: () => null, parentElement: app.document.body,
    scrollHeight: 300, clientHeight: 100
  };
  for (const target of [editable, nested]) {
    const event = (y) => ({ target, touches: [{ clientX: 0, clientY: y }] });
    app.events.touchstart(event(0));
    app.events.touchmove(event(100));
    app.events.touchend({ touches: [] });
  }
  assert.equal(app.reloads(), 0);
});

test('short, horizontal, scrolled, cancelled and declined pulls do not refresh', () => {
  const app = setup();
  const target = { closest: () => null, parentElement: app.document.body };
  const event = (x, y) => ({ target, touches: [{ clientX: x, clientY: y }] });
  app.events.touchstart(event(0, 0));
  app.events.touchmove(event(0, 30));
  app.events.touchend({ touches: [] });
  app.events.touchstart(event(0, 0));
  app.events.touchmove(event(100, 90));
  app.events.touchend({ touches: [] });
  app.window.scrollY = 100;
  app.events.touchstart(event(0, 0));
  app.window.scrollY = 0;
  app.events.touchmove(event(0, 100));
  app.events.touchend({ touches: [] });
  app.events.touchstart(event(0, 0));
  app.events.touchmove(event(0, 100));
  app.events.touchcancel();
  app.events.touchend({ touches: [] });
  app.events.touchstart({ target, touches: [{ clientX: 0, clientY: 0 }, { clientX: 20, clientY: 0 }] });
  app.events.touchmove(event(0, 100));
  app.events.touchend({ touches: [] });
  app.window.confirm = () => false;
  app.events.touchstart(event(0, 0));
  app.events.touchmove(event(0, 100));
  app.events.touchend({ touches: [] });
  assert.equal(app.reloads(), 0);
});

test('pull-to-refresh does not change browser scrolling outside the native app', () => {
  const app = setup(false);
  assert.equal(app.events.touchstart, undefined);
  assert.equal(app.elements.some((element) => element.className === 'app-pull-refresh'), false);
});
