import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

const env = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'test-service-key',
  GUIDE_NOTIFICATION_SECRET: 'test-worker-secret-with-at-least-32-characters',
  BREVO_API_KEY: 'test-brevo-key',
  BREVO_SENDER_EMAIL: 'office@example.com'
};
const job = {
  notification_id: 'fc818840-3324-42bd-a9b0-b68aeb7e0f10',
  claim_token: 'a7b2c2d5-d1a8-457b-b6b0-1c0c3f3c9c51',
  tourist_email: 'tourist@example.com',
  guide_name: 'Guide <Name>',
  guide_contact: '09171234567',
  assigned_at: '2026-12-01T10:00:00Z'
};
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
const request = (secret = env.GUIDE_NOTIFICATION_SECRET) => new Request('https://app.example/worker', {
  method: 'POST', headers: { 'x-notification-secret': secret }
});

async function createHandler(fetchImpl, overrides = {}) {
  assert.ok(existsSync(new URL('./guide-notifications.mjs', import.meta.url)), 'notification handler should exist');
  const { createGuideNotificationHandler } = await import('./guide-notifications.mjs');
  return createGuideNotificationHandler({ env: { ...env, ...overrides }, fetchImpl });
}

test('only the authorized worker can claim queued guide notifications', async () => {
  let calls = 0;
  const handler = await createHandler(async () => { calls += 1; return json([]); });
  const response = await handler(request('wrong-secret'));
  assert.equal(response.status, 401);
  assert.equal(calls, 0);
});

test('rejects a weak worker secret before claiming jobs', async () => {
  let calls = 0;
  const handler = await createHandler(async () => { calls += 1; return json([]); }, { GUIDE_NOTIFICATION_SECRET: 'short' });
  const response = await handler(request('short'));
  assert.equal(response.status, 500);
  assert.equal(calls, 0);
});

test('sends the assigned guide details to the queued verified tourist and marks the job sent', async () => {
  const calls = [];
  const handler = await createHandler(async (input, init = {}) => {
    const url = new URL(input);
    calls.push({ url, init });
    if (url.pathname.endsWith('/claim_guide_assignment_notifications')) return json([job]);
    if (url.hostname === 'api.brevo.com') return json({ messageId: 'message-1' }, 201);
    if (url.pathname.endsWith('/finish_guide_assignment_notification')) return json(true);
    throw new Error(`Unexpected request: ${url}`);
  });
  const response = await handler(request());
  assert.equal(response.status, 200);
  const mail = JSON.parse(calls.find(({ url }) => url.hostname === 'api.brevo.com').init.body);
  assert.deepEqual(mail.to, [{ email: 'tourist@example.com' }]);
  assert.match(mail.htmlContent, /Guide &lt;Name&gt;/);
  assert.match(mail.htmlContent, /09171234567/);
  assert.match(mail.htmlContent, /2026-12-01T10:00:00Z/);
  assert.match(mail.htmlContent, /most recent/i);
  assert.equal(mail.headers.idempotencyKey, job.notification_id);
  const finish = calls.find(({ url }) => url.pathname.endsWith('/finish_guide_assignment_notification'));
  assert.deepEqual(JSON.parse(finish.init.body), { p_id: job.notification_id, p_claim_token: job.claim_token, p_delivered: true });
  assert.doesNotMatch(JSON.stringify(await response.json()), /tourist@example\.com|09171234567/);
});

test('failed delivery and missing guide contact are scheduled for retry', async () => {
  for (const claimed of [job, { ...job, guide_contact: '' }]) {
    const completions = [];
    const handler = await createHandler(async (input, init = {}) => {
      const url = new URL(input);
      if (url.pathname.endsWith('/claim_guide_assignment_notifications')) return json([claimed]);
      if (url.hostname === 'api.brevo.com') return json({ code: 'unavailable' }, 503);
      if (url.pathname.endsWith('/finish_guide_assignment_notification')) {
        completions.push(JSON.parse(init.body));
        return json(true);
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    const response = await handler(request());
    assert.equal(response.status, 502);
    assert.equal(completions.length, 1);
    assert.equal(completions[0].p_delivered, false);
  }
});
