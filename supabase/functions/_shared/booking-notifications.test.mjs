import assert from 'node:assert/strict';
import test from 'node:test';
import { createBookingNotificationHandler } from './booking-notifications.mjs';

const env = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'test-service-key',
  BOOKING_NOTIFICATION_SECRET: 'test-worker-secret-with-at-least-32-characters',
  BREVO_API_KEY: 'test-brevo-key',
  BREVO_SENDER_EMAIL: 'office@example.com'
};
const job = {
  notification_id: 'fc818840-3324-42bd-a9b0-b68aeb7e0f10',
  claim_token: 'a7b2c2d5-d1a8-457b-b6b0-1c0c3f3c9c51',
  tourist_email: 'tourist@example.com',
  notification_type: 'approved'
};
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
const request = (secret = env.BOOKING_NOTIFICATION_SECRET) => new Request('https://app.example/worker', {
  method: 'POST', headers: { 'x-notification-secret': secret }
});

test('sends an approval confirmation to the queued tourist and marks it delivered', async () => {
  const calls = [];
  const handler = createBookingNotificationHandler({
    env,
    fetchImpl: async (input, init = {}) => {
      const url = new URL(input);
      calls.push({ url, init });
      if (url.pathname.endsWith('/claim_booking_notifications')) return json([job]);
      if (url.hostname === 'api.brevo.com') return json({ messageId: 'message-1' }, 201);
      if (url.pathname.endsWith('/finish_booking_notification')) return json(true);
      throw new Error(`Unexpected request: ${url}`);
    }
  });

  const response = await handler(request());
  assert.equal(response.status, 200);
  const mail = JSON.parse(calls.find(({ url }) => url.hostname === 'api.brevo.com').init.body);
  assert.deepEqual(mail.to, [{ email: 'tourist@example.com' }]);
  assert.equal(mail.subject, 'Your Montalban booking has been approved');
  assert.match(mail.htmlContent, /booking has been approved/i);
  const finish = calls.find(({ url }) => url.pathname.endsWith('/finish_booking_notification'));
  assert.deepEqual(JSON.parse(finish.init.body), {
    p_id: job.notification_id,
    p_claim_token: job.claim_token,
    p_delivered: true
  });
});

test('rejects unauthorized worker calls before reading the notification queue', async () => {
  let calls = 0;
  const handler = createBookingNotificationHandler({
    env,
    fetchImpl: async () => { calls += 1; return json([]); }
  });

  const response = await handler(request('wrong-secret'));
  assert.equal(response.status, 401);
  assert.equal(calls, 0);
});
