import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

test('tourist booking page does not display booking-history export controls', () => {
  const html = readFileSync(new URL('../../../../apps/web/user.html', import.meta.url), 'utf8');
  assert.doesNotMatch(html, /id="user-booking-export"/);
  assert.doesNotMatch(html, /frontend\/shared\/js\/booking-export\.js/);
});

test('requires CAPTCHA for tourist attraction bookings', async () => {
  let submit;
  let requestBody;
  let renderedKey;
  let reset = false;
  const form = {
    dataset: {},
    elements: { terms: { checked: true } },
    addEventListener: (name, handler) => { if (name === 'submit') submit = handler; },
    querySelector: () => ({ disabled: false }),
    reset() {}
  };
  const elements = {
    'booking-form': form,
    'booking-email': { value: 'tourist@example.com', addEventListener() {} },
    'booking-code': { value: '123456' },
    'booking-send-code': { disabled: false, addEventListener() {} },
    'booking-email-verification': { hidden: true, disabled: true },
    'booking-captcha': {},
    'booking-error': { hidden: true },
    'booking-success': { hidden: true },
    'guide': { appendChild() {} }
  };
  const window = {
    grecaptcha: {
      render(_container, options) { renderedKey = options.sitekey; return 1; },
      getResponse: () => 'verified-token',
      reset() { reset = true; }
    }
  };
  const context = vm.createContext({
    window,
    GUIDE_NOTIFICATION_ENABLED: false,
    RECAPTCHA_ENABLED: true,
    RECAPTCHA_SITE_KEY: 'test-site-key',
    document: {
      getElementById: (id) => elements[id] || null,
      createElement: () => ({}),
      head: { appendChild() { window.onRecaptchaLoaded(); } }
    },
    appState: { attractions: [{ id: 'a1', barangay_id: 'b1' }], guides: [{ id: 'g1', name: 'Guide One' }] },
    createBookingFromForm: () => ({ attractionId: 'a1' }),
    supabaseClient: {
      auth: { signInWithOtp: async () => ({ error: null }) },
      functions: {
        invoke: async (_name, options) => {
          requestBody = options.body;
          return { data: { ok: true }, error: null };
        }
      }
    }
  });
  vm.runInContext(readFileSync(new URL('./booking.js', import.meta.url), 'utf8'), context);
  context.window.UserBookingFeature.setup(context.appState);
  await new Promise((resolve) => setImmediate(resolve));
  await submit({ preventDefault() {} });
  assert.ok(renderedKey);
  assert.ok(requestBody, 'booking should work without email verification while notifications are disabled');
  assert.equal('email' in requestBody, false);
  assert.equal(elements['booking-email-verification'].hidden, true);
  assert.equal(elements['booking-email-verification'].disabled, true);
  assert.doesNotMatch(elements['booking-success'].textContent, /emailed/i);
  assert.equal(requestBody.captchaToken, 'verified-token');
  assert.equal(reset, true);
});

test('shows why an unassigned attraction cannot be booked before calling the API', async () => {
  let submit;
  let apiCalls = 0;
  const error = { hidden: true, textContent: '' };
  const form = {
    dataset: {},
    elements: { terms: { checked: true } },
    addEventListener: (name, handler) => { if (name === 'submit') submit = handler; },
    querySelector: () => ({ disabled: false }),
    reset() {}
  };
  const context = vm.createContext({
    window: {},
    document: { getElementById: (id) => ({
      'booking-form': form, 'booking-error': error,
      'booking-email': { addEventListener() {} }, 'booking-code': {},
      'booking-send-code': { addEventListener() {} },
      'booking-email-verification': {}
    }[id] || null) },
    appState: { attractions: [{ id: 'legacy', barangay_id: null }] },
    createBookingFromForm: () => ({ attractionId: 'legacy' }),
    supabaseClient: { functions: { invoke: async () => { apiCalls += 1; return { data: { ok: true }, error: null }; } } }
  });
  vm.runInContext(readFileSync(new URL('./booking.js', import.meta.url), 'utf8'), context);
  context.window.UserBookingFeature.setup(context.appState);
  await submit({ preventDefault() {} });
  assert.equal(apiCalls, 0);
  assert.equal(error.hidden, false);
  assert.match(error.textContent, /barangay/i);
});

test('requires a fresh email code before submitting and clears it if the address changes', async () => {
  const handlers = {};
  const email = { value: 'tourist@example.com', addEventListener: (name, fn) => { handlers[`email-${name}`] = fn; } };
  const code = { value: '123456' };
  const send = { disabled: false, addEventListener: (name, fn) => { handlers[`send-${name}`] = fn; } };
  const error = { hidden: true, textContent: '' };
  let bookingCalls = 0;
  let sentEmail;
  const form = {
    dataset: {},
    elements: { terms: { checked: true } },
    addEventListener: (name, fn) => { handlers[name] = fn; },
    querySelector: () => ({ disabled: false }),
    reset() {}
  };
  const elements = {
    'booking-form': form, 'booking-email': email, 'booking-code': code,
    'booking-send-code': send, 'booking-error': error, 'booking-success': { hidden: true },
    'booking-email-verification': { hidden: true, disabled: true }
  };
  const context = vm.createContext({
    window: {},
    GUIDE_NOTIFICATION_ENABLED: true,
    document: { getElementById: (id) => elements[id] || null },
    appState: { attractions: [{ id: 'a1', barangay_id: 'b1' }], guides: [] },
    createBookingFromForm: () => ({ attractionId: 'a1' }),
    supabaseClient: {
      auth: { signInWithOtp: async ({ email: address }) => { sentEmail = address; return { error: null }; } },
      functions: { invoke: async (_name, { body }) => { bookingCalls += 1; assert.equal(body.email, 'tourist@example.com'); assert.equal(body.verificationCode, '123456'); return { data: { ok: true }, error: null }; } }
    }
  });
  vm.runInContext(readFileSync(new URL('./booking.js', import.meta.url), 'utf8'), context);
  context.window.UserBookingFeature.setup(context.appState);
  assert.equal(elements['booking-email-verification'].hidden, false);
  assert.equal(elements['booking-email-verification'].disabled, false);
  await handlers.submit({ preventDefault() {} });
  assert.equal(bookingCalls, 0);
  await handlers['send-click']();
  assert.equal(sentEmail, 'tourist@example.com');
  code.value = '123456';
  await handlers.submit({ preventDefault() {} });
  assert.equal(bookingCalls, 1);
  assert.match(elements['booking-success'].textContent, /email.*(?:delayed|unavailable)/i);
  email.value = 'different@example.com';
  handlers['email-input']();
  assert.equal(code.value, '');
  await handlers.submit({ preventDefault() {} });
  assert.equal(bookingCalls, 1);
});
