import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

test('municipal account form prevents repeat submissions and reports completion', async () => {
  const elements = new Map();
  const element = (id) => {
    if (!elements.has(id)) elements.set(id, {
      dataset: {}, value: '', hidden: false, textContent: '', innerHTML: '',
      classList: { toggle() {} }, listeners: {},
      addEventListener(type, handler) { this.listeners[type] = handler; },
      querySelector() { return this.button; },
      querySelectorAll() { return []; },
      reset() { this.resetCalled = true; }
    });
    return elements.get(id);
  };
  const form = element('create-municipal-admin-form');
  form.button = { disabled: false, textContent: 'Create municipal admin' };
  element('new-municipal-admin-name').value = 'New Admin';
  element('new-municipal-admin-email').value = 'new@example.com';
  element('new-municipal-admin-password').value = 'password123';
  let resolveRequest;
  const calls = [];
  const client = {
    from() { return { select() { return this; }, eq() { return this; }, order() { return Promise.resolve({ data: [], error: null }); } }; },
    functions: { invoke(name, options) { calls.push({ name, options }); return new Promise((resolve) => { resolveRequest = resolve; }); } }
  };
  const context = vm.createContext({
    document: { getElementById: element },
    window: {}, supabaseClient: client, escapeHtml: String
  });
  vm.runInContext(readFileSync(new URL('./local-admin.js', import.meta.url), 'utf8'), context);
  context.window.LocalAdminFeature.setup();
  const submission = form.listeners.submit({ preventDefault() {} });
  assert.equal(form.button.disabled, true);
  assert.equal(calls[0].options.body.action, 'create-municipal-admin');
  resolveRequest({ data: { ok: true }, error: null });
  await submission;
  assert.equal(form.button.disabled, false);
  assert.equal(form.resetCalled, true);
  assert.match(element('local-admin-message').textContent, /created/i);
});
