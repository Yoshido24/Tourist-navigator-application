import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

test('guide login uses a six-digit email code instead of a password', () => {
  const html = readFileSync(new URL('../../../../apps/mobile/guide-login.html', import.meta.url), 'utf8');
  assert.match(html, /id="guide-auth-otp-group"[^>]*hidden[\s\S]*?id="guide-auth-code"[^>]*inputmode="numeric"[^>]*maxlength="6"/);
  assert.match(html, /frontend\/shared\/js\/email-otp-login\.js/);
  assert.doesNotMatch(html, /id="guide-auth-password"/);
});

test('guide role is checked after OTP and rejected guides are signed out', async () => {
  let setupOptions;
  let start;
  let signedOut = false;
  const message = { hidden: true, textContent: '', classList: { toggle() {} } };
  const elements = {
    'guide-auth-login-form': {},
    'guide-auth-email': { value: 'guide@example.com' },
    'guide-auth-otp-group': {},
    'guide-auth-code': {},
    'guide-auth-login-submit': {},
    'guide-auth-change-email': {},
    'guide-auth-login-message': message
  };
  const context = vm.createContext({
    window: {
      EmailOtpLogin: { setup(options) { setupOptions = options; } },
      alert() {},
      prompt: () => null,
      location: { href: '' }
    },
    document: {
      getElementById: (id) => elements[id],
      addEventListener: (event, handler) => { if (event === 'DOMContentLoaded') start = handler; }
    },
    supabaseClient: {
      auth: {
        signOut: async () => { signedOut = true; },
        onAuthStateChange() {},
        resetPasswordForEmail: async () => ({})
      },
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: { id: 'guide-1', status: 'Rejected' }, error: null })
          })
        })
      })
    }
  });
  vm.runInContext(readFileSync(new URL('./guide-login.js', import.meta.url), 'utf8'), context);
  start();
  await setupOptions.onVerified({ user: { id: 'guide-auth-user' } });
  assert.equal(signedOut, true);
  assert.match(message.textContent, /not been approved/i);
});

test('a rejected guide session is signed out when the dashboard starts', async () => {
  let start;
  let signedOut = false;
  let redirected = '';
  const context = vm.createContext({
    window: { location: { replace: (value) => { redirected = value; } } },
    document: {
      getElementById: () => null,
      querySelectorAll: () => [],
      addEventListener: (event, handler) => { if (event === 'DOMContentLoaded') start = handler; }
    },
    getAuthSession: async () => ({ user: { id: 'rejected-guide' } }),
    getSessionRole: () => 'authenticated',
    loadState: async () => ({ guides: [{ id: 'g1', auth_user_id: 'rejected-guide', status: 'Rejected' }], bookings: [] }),
    supabaseClient: { auth: { signOut: async () => { signedOut = true; } } }
  });
  vm.runInContext(readFileSync(new URL('../../js/portal.js', import.meta.url), 'utf8'), context);
  await start();
  assert.equal(signedOut, true);
  assert.equal(redirected, 'guide-login.html');
});

test('a failed dashboard load keeps the guide signed in and offers a retry', async () => {
  for (const failedPart of ['guides', 'state']) {
    let start;
    let signedOut = false;
    let redirected = '';
    const elements = {
      'guide-load-error': { hidden: true },
      'guide-content': { hidden: false }
    };
    const window = { location: { replace: (value) => { redirected = value; } } };
    const context = vm.createContext({
      window,
      document: {
        getElementById: (id) => elements[id] || null,
        querySelectorAll: () => [],
        addEventListener: (event, handler) => { if (event === 'DOMContentLoaded') start = handler; }
      },
      getAuthSession: async () => ({ user: { id: 'guide-user' } }),
      getSessionRole: () => 'authenticated',
      loadState: async () => {
        window.lastLoadErrors = { [failedPart]: new Error('Offline') };
        return { guides: [], bookings: [] };
      },
      supabaseClient: { auth: { signOut: async () => { signedOut = true; } } }
    });
    vm.runInContext(readFileSync(new URL('../../js/portal.js', import.meta.url), 'utf8'), context);
    await start();
    assert.equal(signedOut, false);
    assert.equal(redirected, '');
    assert.equal(elements['guide-load-error'].hidden, false);
    assert.equal(elements['guide-content'].hidden, true);
  }
});
