import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

test('a tourist with an existing email can verify it and apply as a guide', async () => {
  const handlers = {};
  const fields = {
    name: 'Guide Name', email: 'tourist@example.com', specialty: 'Nature', contact: '09171234567',
    address: 'Montalban', idNumber: 'ID-123', experience: 'Local guide', availability: 'Weekends',
    interviewDate: '2027-01-01', interviewTime: '09:00', terms: 'on', verificationCode: '123456'
  };
  const form = {
    addEventListener: (type, fn) => { handlers[`form-${type}`] = fn; },
    querySelector: () => ({ disabled: false }),
    reset() {}
  };
  const toggle = { checked: true, addEventListener: (type, fn) => { handlers[`toggle-${type}`] = fn; } };
  const email = { value: fields.email, addEventListener: (type, fn) => { handlers[`email-${type}`] = fn; } };
  const code = { value: fields.verificationCode };
  const send = { disabled: false, addEventListener: (type, fn) => { handlers[`send-${type}`] = fn; } };
  const message = { textContent: '', hidden: true, classList: { toggle() {} } };
  const elements = {
    'guide-auth-application-form': form, 'guide-auth-application-message': message,
    'guide-existing-user': toggle, 'guide-existing-user-option': { hidden: true },
    'guide-auth-email': email, 'guide-existing-code': code,
    'guide-send-code': send, 'guide-password-fields': { hidden: false },
    'guide-existing-email-fields': { hidden: true },
    'guide-auth-password-application': { required: true }, 'guide-auth-password-confirm': { required: true }
  };
  let sentEmail;
  let application;
  const context = vm.createContext({
    GUIDE_NOTIFICATION_ENABLED: true,
    document: {
      getElementById: (id) => elements[id] || null,
      addEventListener: (_type, fn) => fn()
    },
    FormData: class { get(key) { return key === 'verificationCode' ? code.value : fields[key]; } },
    supabaseClient: {
      auth: {
        signInWithOtp: async ({ email: address, options }) => { sentEmail = address; assert.equal(options.shouldCreateUser, false); return { error: null }; },
        signUp: async () => { throw new Error('Existing tourist account must not be recreated'); }
      },
      functions: { invoke: async (_name, { body }) => { application = body; return { data: { ok: true }, error: null }; } }
    }
  });
  vm.runInContext(readFileSync(new URL('./guide-signup.js', import.meta.url), 'utf8'), context);
  assert.equal(elements['guide-existing-user-option'].hidden, false);
  assert.equal(toggle.disabled, false);
  assert.equal(typeof handlers['toggle-change'], 'function');
  handlers['toggle-change']();
  await handlers['send-click']();
  code.value = '123456';
  await handlers['form-submit']({ preventDefault() {} });
  assert.equal(sentEmail, 'tourist@example.com');
  assert.equal(application.action, 'register-guide-existing-user');
  assert.equal(application.email, 'tourist@example.com');
  assert.equal(application.verificationCode, '123456');
  assert.equal(application.name, 'Guide Name');
  assert.match(message.textContent, /submitted/i);
});

test('ordinary signup does not report an obfuscated existing account as submitted', async () => {
  for (const identities of [[], [{ id: 'new-identity' }]]) {
    let submit;
    const fields = { terms: 'on', email: 'tourist@example.com', password: 'Password123', confirmPassword: 'Password123' };
    const message = { textContent: '', hidden: true, classList: { toggle() {} } };
    const elements = {
      'guide-auth-application-form': {
        addEventListener: (_type, fn) => { submit = fn; },
        querySelector: () => ({ disabled: false }),
        reset() {}
      },
      'guide-auth-application-message': message,
      'guide-existing-user': { checked: false, addEventListener() {} },
      'guide-existing-user-option': { hidden: true },
      'guide-auth-email': { addEventListener() {} },
      'guide-existing-code': { value: '' },
      'guide-send-code': { addEventListener() {} }
    };
    const context = vm.createContext({
      GUIDE_NOTIFICATION_ENABLED: true,
      document: { getElementById: (id) => elements[id], addEventListener: (_type, fn) => fn() },
      FormData: class { get(key) { return fields[key] || ''; } },
      URL,
      window: { location: { href: 'https://example.com/guide-signup.html' } },
      supabaseClient: { auth: { signUp: async () => ({ data: { user: { identities } }, error: null }) } }
    });
    vm.runInContext(readFileSync(new URL('./guide-signup.js', import.meta.url), 'utf8'), context);
    await submit({ preventDefault() {} });
    if (identities.length) assert.match(message.textContent, /application submitted/i);
    else {
      assert.doesNotMatch(message.textContent, /application submitted/i);
      assert.match(message.textContent, /already used/i);
    }
  }
});

test('hides the existing tourist account option until the notification backend is ready', () => {
  const toggle = { checked: false, disabled: false, addEventListener() {} };
  const option = { hidden: true };
  const elements = {
    'guide-auth-application-form': { addEventListener() {} },
    'guide-auth-application-message': {},
    'guide-existing-user': toggle,
    'guide-existing-user-option': option,
    'guide-auth-email': { addEventListener() {} },
    'guide-existing-code': {},
    'guide-send-code': { addEventListener() {} }
  };
  const context = vm.createContext({
    document: { getElementById: (id) => elements[id], addEventListener: (_type, fn) => fn() }
  });
  vm.runInContext(readFileSync(new URL('./guide-signup.js', import.meta.url), 'utf8'), context);
  assert.equal(option.hidden, true);
  assert.equal(toggle.disabled, true);
});
