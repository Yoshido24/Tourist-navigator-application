import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

const handlerPath = new URL('./local-accounts.mjs', import.meta.url);
const configPath = new URL('../../config.toml', import.meta.url);
const env = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'anon-test-key',
  SUPABASE_SERVICE_ROLE_KEY: 'service-role-test-key'
};

const provisionBody = {
  action: 'create-barangay-admin',
  email: 'captain@example.com',
  password: 'a-strong-password',
  name: 'Barangay Captain',
  barangayIds: ['b1', 'b2']
};
const registerBody = {
  action: 'register-resort-manager',
  email: 'owner@example.com',
  verificationCode: '123456',
  name: 'Resort Owner',
  contact: '09171234567',
  termsAccepted: true,
  resort: {
    name: 'Sunset Resort',
    barangayId: 'b1',
    description: 'Pool and cottages',
    address: 'Purok 1',
    services: []
  }
};
const guideBody = {
  action: 'register-guide-existing-user',
  email: 'tourist@example.com',
  verificationCode: '123456',
  termsAccepted: true,
  name: 'Tour Guide',
  specialty: 'Nature trails',
  contact: '09171234567',
  address: 'Montalban',
  idNumber: 'ID-123',
  experience: 'Local guide',
  availability: 'Weekends',
  interviewDate: '2027-01-01',
  interviewTime: '09:00'
};

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function request(body, token = 'caller-token') {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  return new Request('https://example.supabase.co/functions/v1/local-accounts', {
    method: 'POST',
    headers,
    body: JSON.stringify(body)
  });
}

// A tiny in-memory Supabase: records every call so tests can assert what was (not) written.
function createBackend({ callerRole = 'municipal_super_admin', assigned = [], barangays = ['b1', 'b2'], failSubmission = false, existingManager = false, existingApplication = null } = {}) {
  const calls = [];
  const fetchImpl = async (input, init = {}) => {
    const url = new URL(input);
    const method = init.method || 'GET';
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ method, path: url.pathname, search: url.search, body });

    if (url.pathname === '/auth/v1/user') {
      return callerRole === null
        ? jsonResponse({ msg: 'invalid' }, 401)
        : jsonResponse({ id: 'caller-id', app_metadata: { role: callerRole } });
    }
    if (url.pathname.endsWith('/rest/v1/barangays')) {
      const requested = [...url.searchParams.get('id').matchAll(/"([^"]+)"/g)].map((m) => m[1]);
      return jsonResponse(barangays.filter((id) => requested.includes(id)).map((id) => ({ id })));
    }
    if (url.pathname.endsWith('/rest/v1/barangay_admin_assignments') && method === 'GET') {
      const requested = [...url.searchParams.get('barangay_id').matchAll(/"([^"]+)"/g)].map((m) => m[1]);
      return jsonResponse(assigned.filter((id) => requested.includes(id)).map((barangay_id) => ({ barangay_id })));
    }
    if (url.pathname === '/auth/v1/admin/users' && method === 'POST') {
      return jsonResponse({ id: 'new-admin-id' });
    }
    if (url.pathname === '/auth/v1/signup') {
      return jsonResponse({ id: 'new-manager-id', identities: [{ id: 'identity-id' }] });
    }
    if (url.pathname === '/auth/v1/verify') {
      return jsonResponse({ user: { id: 'verified-owner', email: body.email, email_confirmed_at: '2026-11-17T08:00:00Z' } });
    }
    if (url.pathname.endsWith('/rest/v1/resort_managers') && method === 'GET') {
      return jsonResponse(existingManager ? [{ auth_user_id: 'verified-owner' }] : []);
    }
    if (url.pathname.endsWith('/rest/v1/guides') && method === 'GET') return jsonResponse([]);
    if (url.pathname.endsWith('/rest/v1/resort_manager_applications') && method === 'GET') {
      return jsonResponse(existingApplication ? [{ status: existingApplication }] : []);
    }
    if (url.pathname.startsWith('/auth/v1/admin/users/') && method === 'DELETE') {
      return jsonResponse({});
    }
    if (url.pathname.endsWith('/rest/v1/resort_manager_applications') && failSubmission) {
      return jsonResponse({ message: 'boom' }, 500);
    }
    if (method === 'POST' && url.pathname.includes('/rest/v1/')) {
      return new Response(null, { status: 201 });
    }
    throw new Error(`Unexpected request: ${method} ${url}`);
  };
  const find = (method, path) => calls.filter((c) => c.method === method && c.path.endsWith(path));
  return { calls, fetchImpl, find };
}

async function createHandler(fetchImpl) {
  assert.ok(existsSync(handlerPath), 'local accounts handler should exist');
  const { createLocalAccountsHandler } = await import('./local-accounts.mjs');
  return createLocalAccountsHandler({ env, fetchImpl, now: () => new Date('2026-11-17T08:00:00.000Z') });
}

test('a municipal admin can create another municipal admin', async () => {
  const backend = createBackend();
  const response = await (await createHandler(backend.fetchImpl))(request({
    action: 'create-municipal-admin',
    email: 'admin@example.com',
    password: 'a-strong-password',
    name: 'Municipal Admin'
  }));
  assert.equal(response.status, 200);
  const [created] = backend.find('POST', '/auth/v1/admin/users');
  assert.equal(created.body.app_metadata.role, 'municipal_super_admin');
  assert.equal(created.body.email, 'admin@example.com');
  assert.equal(backend.find('POST', '/rest/v1/barangay_admin_assignments').length, 0);
});

test('other users cannot create municipal admins', async () => {
  for (const role of ['barangay_admin', 'authenticated', null]) {
    const backend = createBackend({ callerRole: role });
    const response = await (await createHandler(backend.fetchImpl))(request({
      action: 'create-municipal-admin', email: 'admin@example.com',
      password: 'a-strong-password', name: 'Municipal Admin'
    }));
    assert.ok([401, 403].includes(response.status));
    assert.equal(backend.find('POST', '/auth/v1/admin/users').length, 0);
  }
});

test('municipal admin creation validates credentials before writing', async () => {
  const backend = createBackend();
  const response = await (await createHandler(backend.fetchImpl))(request({
    action: 'create-municipal-admin', email: 'not-an-email',
    password: 'short', name: 'Municipal Admin'
  }));
  assert.equal(response.status, 400);
  assert.equal(backend.find('POST', '/auth/v1/admin/users').length, 0);
});

test('a verified tourist can submit a guide application without replacing their account', async () => {
  const backend = createBackend();
  const response = await (await createHandler(backend.fetchImpl))(request(guideBody, null));
  assert.equal(response.status, 200);
  const [application] = backend.find('POST', '/rest/v1/guides');
  assert.equal(application.body.auth_user_id, 'verified-owner');
  assert.equal(application.body.email, 'tourist@example.com');
  assert.equal(application.body.status, 'Pending');
  assert.equal(application.body.name, 'Tour Guide');
  assert.equal(backend.find('POST', '/auth/v1/admin/users').length, 0);
  assert.equal(backend.calls.filter((call) => call.method === 'DELETE').length, 0);
});

test('guide applications for an existing account require its fresh email code', async () => {
  const backend = createBackend();
  let verified = false;
  const fetchImpl = async (input, init = {}) => {
    if (new URL(input).pathname === '/auth/v1/verify') {
      verified = true;
      return jsonResponse({ error: 'invalid' }, 400);
    }
    return backend.fetchImpl(input, init);
  };
  const response = await (await createHandler(fetchImpl))(request(guideBody, null));
  assert.equal(response.status, 400);
  assert.equal(verified, true);
  assert.equal(backend.find('POST', '/rest/v1/guides').length, 0);
});

test('an existing guide application cannot be replaced by a repeat request', async () => {
  const backend = createBackend();
  const fetchImpl = async (input, init = {}) =>
    new URL(input).pathname.endsWith('/rest/v1/guides') && (init.method || 'GET') === 'GET'
      ? jsonResponse([{ id: 'existing-guide' }]) : backend.fetchImpl(input, init);
  const response = await (await createHandler(fetchImpl))(request(guideBody, null));
  assert.equal(response.status, 409);
  assert.equal(backend.find('POST', '/rest/v1/guides').length, 0);
});

test('guide application rejects a mismatched verified email and staff accounts', async () => {
  for (const user of [
    { id: 'verified-owner', email: 'other@example.com', email_confirmed_at: '2026-11-17T08:00:00Z' },
    { id: 'verified-owner', email: guideBody.email, email_confirmed_at: '2026-11-17T08:00:00Z', app_metadata: { role: 'barangay_admin' } }
  ]) {
    const backend = createBackend();
    const fetchImpl = async (input, init = {}) =>
      new URL(input).pathname === '/auth/v1/verify' ? jsonResponse({ user }) : backend.fetchImpl(input, init);
    const response = await (await createHandler(fetchImpl))(request(guideBody, null));
    assert.ok([400, 409].includes(response.status));
    assert.equal(backend.find('POST', '/rest/v1/guides').length, 0);
  }
  const backend = createBackend({ existingManager: true });
  const response = await (await createHandler(backend.fetchImpl))(request(guideBody, null));
  assert.equal(response.status, 409);
  assert.equal(backend.find('POST', '/rest/v1/guides').length, 0);
});

test('guide application rejects invalid calendar dates before creating a record', async () => {
  const backend = createBackend();
  const response = await (await createHandler(backend.fetchImpl))(request({ ...guideBody, interviewDate: '2027-02-30' }, null));
  assert.equal(response.status, 400);
  assert.equal(backend.find('POST', '/rest/v1/guides').length, 0);
});

test('resort registration rejects requests without an email verification code', async () => {
  const backend = createBackend();
  const { verificationCode, ...body } = registerBody;
  const response = await (await createHandler(backend.fetchImpl))(request(body, null));
  assert.equal(response.status, 400);
  assert.equal(backend.find('POST', '/auth/v1/admin/users').length, 0);
  assert.equal(backend.find('POST', '/rest/v1/resort_manager_applications').length, 0);
});

test('resort registration uses the verified email identity and never creates a confirmed password account', async () => {
  const backend = createBackend();
  const fetchImpl = async (input, init = {}) => {
    if (new URL(input).pathname === '/auth/v1/verify') {
      const body = JSON.parse(init.body);
      assert.equal(init.headers.apikey, env.SUPABASE_ANON_KEY);
      assert.deepEqual(body, { email: 'owner@example.com', token: '123456', type: 'email' });
      return jsonResponse({ user: { id: 'verified-owner', email: 'owner@example.com', email_confirmed_at: '2026-11-17T08:00:00Z' } });
    }
    return backend.fetchImpl(input, init);
  };
  const response = await (await createHandler(fetchImpl))(request({ ...registerBody, verificationCode: '123456', ownerId: 'other-user' }, null));
  assert.equal(response.status, 200);
  assert.equal(backend.find('POST', '/auth/v1/admin/users').length, 0);
  const [application] = backend.find('POST', '/rest/v1/resort_manager_applications');
  assert.equal(application.body.auth_user_id, 'verified-owner');
  assert.equal(application.body.email, 'owner@example.com');
  for (const table of ['/rest/v1/resort_managers', '/rest/v1/resort_manager_applications']) {
    const [lookup] = backend.find('GET', table);
    assert.equal(new URLSearchParams(lookup.search).get('auth_user_id'), 'eq.verified-owner');
  }
});

test('an invalid code or mismatched verified email cannot submit an application', async () => {
  for (const verified of [
    jsonResponse({ message: 'invalid OTP' }, 403),
    jsonResponse({ user: { id: 'someone', email: 'other@example.com', email_confirmed_at: '2026-11-17T08:00:00Z' } })
  ]) {
    const backend = createBackend();
    const fetchImpl = async (input, init = {}) => new URL(input).pathname === '/auth/v1/verify' ? verified : backend.fetchImpl(input, init);
    const response = await (await createHandler(fetchImpl))(request({ ...registerBody, verificationCode: '123456' }, null));
    assert.equal(response.status, 400);
    assert.equal(backend.find('POST', '/rest/v1/resort_manager_applications').length, 0);
  }
});

test('allows public registration while the handler checks staff authorization', () => {
  const config = readFileSync(configPath, 'utf8');
  assert.match(config, /\[functions\.local-accounts\]\s*verify_jwt\s*=\s*false/);
});

test('a duplicate application does not modify or delete the existing account', async () => {
  const backend = createBackend();
  const fetchImpl = async (input, init = {}) => {
    const url = new URL(input);
    if (url.pathname.endsWith('/rest/v1/resort_manager_applications') && init.method === 'POST') {
      return jsonResponse({ code: '23505' }, 409);
    }
    return backend.fetchImpl(input, init);
  };
  const response = await (await createHandler(fetchImpl))(request(registerBody, null));
  assert.equal(response.status, 409);
  assert.match((await response.clone().json()).error, /already exists/i);
  assert.equal(backend.find('POST', '/rest/v1/resort_managers').length, 0);
  assert.equal(backend.calls.filter((call) => call.method === 'DELETE').length, 0);
});

test('existing owner accounts and applications cannot be resubmitted or reset', async () => {
  for (const options of [{ existingManager: true }, { existingApplication: 'Approved' }, { existingApplication: 'Rejected' }, { existingApplication: 'Pending' }]) {
    const backend = createBackend(options);
    const response = await (await createHandler(backend.fetchImpl))(request(registerBody, null));
    assert.equal(response.status, 409);
    assert.equal(backend.find('POST', '/rest/v1/resort_manager_applications').length, 0);
    assert.equal(backend.calls.filter((call) => call.method === 'DELETE' || call.method === 'PATCH').length, 0);
  }
});

test('reports temporary Auth verification failures without saving an application', async () => {
  const backend = createBackend();
  const fetchImpl = async (input, init = {}) => {
    const url = new URL(input);
    if (url.pathname === '/auth/v1/verify' && (init.method || 'GET') === 'POST') {
      return jsonResponse({ code: 'unexpected_provider_error' }, 503);
    }
    return backend.fetchImpl(input, init);
  };
  const response = await (await createHandler(fetchImpl))(request(registerBody, null));
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, 'Email verification is temporarily unavailable. Please try again later.');
  assert.equal(backend.find('POST', '/rest/v1/resort_manager_applications').length, 0);
});

test('does not expose authentication tokens returned by email verification', async () => {
  const backend = createBackend();
  const fetchImpl = async (input, init = {}) => {
    const url = new URL(input);
    if (url.pathname === '/auth/v1/verify') {
      return jsonResponse({ access_token: 'private-access-token', refresh_token: 'private-refresh-token',
        user: { id: 'verified-owner', email: 'owner@example.com', email_confirmed_at: '2026-11-17T08:00:00Z' } });
    }
    return backend.fetchImpl(input, init);
  };
  const response = await (await createHandler(fetchImpl))(request(registerBody, null));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
});

test('rejects staff provisioning from callers that are not Municipal Super Admins', async () => {
  for (const callerRole of ['barangay_admin', 'resort_manager', 'tourist']) {
    const backend = createBackend({ callerRole });
    const response = await (await createHandler(backend.fetchImpl))(request(provisionBody));
    assert.equal(response.status, 403);
    assert.equal(backend.find('POST', '/auth/v1/admin/users').length, 0);
  }
});

test('rejects staff provisioning without a valid session', async () => {
  const backend = createBackend({ callerRole: null });
  const response = await (await createHandler(backend.fetchImpl))(request(provisionBody));
  assert.equal(response.status, 401);
  assert.equal(backend.find('POST', '/auth/v1/admin/users').length, 0);
});

test('rejects a second Barangay Admin for an already-covered barangay and creates nothing', async () => {
  const backend = createBackend({ assigned: ['b2'] });
  const response = await (await createHandler(backend.fetchImpl))(request(provisionBody));
  assert.equal(response.status, 409);
  assert.equal(backend.find('POST', '/auth/v1/admin/users').length, 0);
  assert.equal(backend.find('POST', '/rest/v1/barangay_admin_assignments').length, 0);
});

test('creates a Barangay Admin with trusted role metadata and one assignment per barangay', async () => {
  const backend = createBackend({ callerRole: 'admin' });
  const response = await (await createHandler(backend.fetchImpl))(request(provisionBody));
  const payload = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(payload, { ok: true, userId: 'new-admin-id' });

  const [created] = backend.find('POST', '/auth/v1/admin/users');
  assert.equal(created.body.email, 'captain@example.com');
  assert.equal(created.body.app_metadata.role, 'barangay_admin');
  assert.equal(created.body.email_confirm, true);
  const [assignments] = backend.find('POST', '/rest/v1/barangay_admin_assignments');
  assert.deepEqual(assignments.body, [
    { barangay_id: 'b1', auth_user_id: 'new-admin-id' },
    { barangay_id: 'b2', auth_user_id: 'new-admin-id' }
  ]);
  assert.ok(!JSON.stringify(payload).includes('password'));
});

test('removes the new account when the assignment cannot be saved', async () => {
  const backend = createBackend();
  const inner = backend.fetchImpl;
  const fetchImpl = async (input, init = {}) => {
    const url = new URL(input);
    if (url.pathname.endsWith('/rest/v1/barangay_admin_assignments') && init.method === 'POST') {
      backend.calls.push({ method: 'POST', path: url.pathname, body: JSON.parse(init.body) });
      return jsonResponse({ code: '23505' }, 409);
    }
    return inner(input, init);
  };
  const response = await (await createHandler(fetchImpl))(request(provisionBody));
  assert.equal(response.status, 409);
  assert.equal(backend.find('DELETE', '/auth/v1/admin/users/new-admin-id').length, 1);
});

test('rejects invalid staff input before any write', async () => {
  const bad = [
    { ...provisionBody, email: 'not-an-email' },
    { ...provisionBody, password: 'short' },
    { ...provisionBody, barangayIds: [] },
    { ...provisionBody, barangayIds: ['b1', 'b1'] },
    { ...provisionBody, barangayIds: ['missing'] }
  ];
  for (const body of bad) {
    const backend = createBackend();
    const response = await (await createHandler(backend.fetchImpl))(request(body));
    assert.equal(response.status, 400);
    assert.equal(backend.find('POST', '/auth/v1/admin/users').length, 0);
  }
});

test('self-registration creates a pending owner application but grants no access before approval', async () => {
  const backend = createBackend();
  const hostile = {
    ...registerBody,
    role: 'municipal_super_admin',
    app_metadata: { role: 'admin' },
    ownerId: 'someone-else',
    resort: { ...registerBody.resort, owner_id: 'someone-else', status: 'Approved' }
  };
  const response = await (await createHandler(backend.fetchImpl))(request(hostile, null));
  assert.equal(response.status, 200);

  assert.equal(backend.find('POST', '/auth/v1/admin/users').length, 0);

  const [application] = backend.find('POST', '/rest/v1/resort_manager_applications');
  assert.equal(application.body.auth_user_id, 'verified-owner');
  assert.equal(application.body.email, 'owner@example.com');
  assert.equal(application.body.status, 'Pending');
  assert.equal(application.body.resort.barangayId, 'b1');
  assert.deepEqual(application.body.resort.services, []);
  assert.equal(backend.find('POST', '/rest/v1/resort_managers').length, 0);
  assert.equal(backend.find('POST', '/rest/v1/resort_submissions').length, 0);
  assert.equal(backend.find('POST', '/rest/v1/resorts').length, 0);
  assert.equal(backend.find('POST', '/rest/v1/barangay_admin_assignments').length, 0);
});

test('allows owner registration without services and stores an empty service list', async () => {
  const backend = createBackend();
  const { services, ...resort } = registerBody.resort;
  const response = await (await createHandler(backend.fetchImpl))(request({ ...registerBody, resort }, null));
  assert.equal(response.status, 200);
  const [application] = backend.find('POST', '/rest/v1/resort_manager_applications');
  assert.deepEqual(application.body.resort.services, []);
});

test('requires services to be added after account approval', async () => {
  const backend = createBackend();
  const body = { ...registerBody, resort: { ...registerBody.resort, services: [
    { type: 'day_visit', name: 'Entry', fee: 250, pricingUnit: 'person' }
  ] } };
  const response = await (await createHandler(backend.fetchImpl))(request(body, null));
  assert.equal(response.status, 400);
  assert.equal(backend.find('POST', '/auth/v1/signup').length, 0);
});

test('rejects invalid resort-manager registration without creating records', async () => {
  const bad = [
    { ...registerBody, termsAccepted: false },
    { ...registerBody, email: 'nope' },
    { ...registerBody, verificationCode: '123' },
    { ...registerBody, name: '' },
    { ...registerBody, resort: { ...registerBody.resort, name: '' } },
    { ...registerBody, resort: { ...registerBody.resort, barangayId: 'missing' } },
    { ...registerBody, resort: { ...registerBody.resort, services: [{ type: 'payment', name: 'Fake', fee: -1 }] } },
    { ...registerBody, resort: { ...registerBody.resort, services: [{ type: 'activity', name: 'Kayak', fee: 'free' }] } }
  ];
  for (const body of bad) {
    const backend = createBackend();
    const response = await (await createHandler(backend.fetchImpl))(request(body, null));
    assert.equal(response.status, 400);
    assert.equal(backend.find('POST', '/auth/v1/signup').length, 0);
    assert.equal(backend.find('POST', '/rest/v1/resort_managers').length, 0);
  }
});

test('keeps the verified account when the application cannot be saved', async () => {
  const backend = createBackend({ failSubmission: true });
  const response = await (await createHandler(backend.fetchImpl))(request(registerBody, null));
  assert.equal(response.status, 502);
  assert.match((await response.json()).error, /new code/i);
  assert.equal(backend.calls.filter((call) => call.method === 'DELETE').length, 0);
});

test('a consumed verification code cannot be replayed after a failed save', async () => {
  const backend = createBackend({ failSubmission: true });
  let used = false;
  const fetchImpl = async (input, init = {}) => {
    if (new URL(input).pathname === '/auth/v1/verify') {
      if (used) return jsonResponse({ message: 'expired code' }, 403);
      used = true;
    }
    return backend.fetchImpl(input, init);
  };
  const handler = await createHandler(fetchImpl);
  assert.equal((await handler(request(registerBody, null))).status, 502);
  assert.equal((await handler(request(registerBody, null))).status, 400);
  assert.equal(backend.calls.filter((call) => call.method === 'DELETE').length, 0);
});
