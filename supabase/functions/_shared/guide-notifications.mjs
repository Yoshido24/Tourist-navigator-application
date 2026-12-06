const jsonResponse = (body, status) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json' }
});

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);

async function matchesSecret(actual, expected) {
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([actual, expected].map((value) =>
    crypto.subtle.digest('SHA-256', encoder.encode(value))));
  return new Uint8Array(a).reduce((difference, byte, index) => difference | (byte ^ new Uint8Array(b)[index]), 0) === 0;
}

export function createGuideNotificationHandler({ env, fetchImpl = fetch }) {
  return async (request) => {
    if (request.method !== 'POST') return jsonResponse({ ok: false, error: 'Method not allowed.' }, 405);
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY || (env.GUIDE_NOTIFICATION_SECRET || '').length < 32 ||
        !env.BREVO_API_KEY || !env.BREVO_SENDER_EMAIL) {
      console.error('Guide notification worker is missing required server secrets.');
      return jsonResponse({ ok: false, error: 'Notification service is not configured.' }, 500);
    }
    if (!(await matchesSecret(request.headers.get('x-notification-secret') || '', env.GUIDE_NOTIFICATION_SECRET))) {
      return jsonResponse({ ok: false, error: 'Unauthorized.' }, 401);
    }

    const rpc = async (name, body) => {
      const response = await fetchImpl(`${env.SUPABASE_URL}/rest/v1/rpc/${name}`, {
        method: 'POST',
        headers: {
          apikey: env.SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10000)
      });
      if (!response.ok) throw new Error(`Notification database request failed with HTTP ${response.status}.`);
      return response.json();
    };

    try {
      const jobs = await rpc('claim_guide_assignment_notifications', {});
      if (!Array.isArray(jobs)) throw new Error('Notification database returned an invalid queue.');
      let failed = false;
      for (const job of jobs) {
        let delivered = false;
        try {
          if (!job.tourist_email || !job.guide_name || !job.guide_contact?.trim() || !job.assigned_at) {
            throw new Error('The assigned guide has no contact number or the notification is incomplete.');
          }
          const response = await fetchImpl('https://api.brevo.com/v3/smtp/email', {
            method: 'POST',
            headers: { 'api-key': env.BREVO_API_KEY, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              sender: { email: env.BREVO_SENDER_EMAIL, name: 'Montalban Navigator' },
              to: [{ email: job.tourist_email }],
              subject: 'Your Montalban guide has been assigned',
              htmlContent: `<p>Your guide has been assigned.</p><p>Guide: ${escapeHtml(job.guide_name)}<br>Phone: ${escapeHtml(job.guide_contact)}<br>Assigned at: ${escapeHtml(job.assigned_at)}</p><p>If you receive another assignment, use the one with the most recent assignment time.</p>`,
              headers: { idempotencyKey: job.notification_id }
            }),
            signal: AbortSignal.timeout(10000)
          });
          if (!response.ok) {
            const details = await response.json().catch(() => ({}));
            if (details.code !== 'duplicate_parameter' || !/idempotency/i.test(details.message || '')) {
              throw new Error(`Email provider returned HTTP ${response.status}.`);
            }
          }
          delivered = true;
        } catch (error) {
          failed = true;
          console.error('Guide notification delivery failed:', error.message);
        }
        const recorded = await rpc('finish_guide_assignment_notification', {
          p_id: job.notification_id, p_claim_token: job.claim_token, p_delivered: delivered
        });
        if (recorded !== true) {
          failed = true;
          console.error('Guide notification claim was cancelled or expired before completion.');
        }
      }
      return jsonResponse({ ok: !failed }, failed ? 502 : 200);
    } catch (error) {
      console.error('Guide notification processing failed:', error.message);
      return jsonResponse({ ok: false, error: 'Notification processing failed.' }, 502);
    }
  };
}
