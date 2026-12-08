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

export function createBookingNotificationHandler({ env, fetchImpl = fetch }) {
  return async (request) => {
    if (request.method !== 'POST') return jsonResponse({ ok: false, error: 'Method not allowed.' }, 405);
    
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY || 
        (env.BOOKING_NOTIFICATION_SECRET || '').length < 32 ||
        !env.BREVO_API_KEY || !env.BREVO_SENDER_EMAIL) {
      console.error('Booking notification worker is missing required server secrets.');
      return jsonResponse({ ok: false, error: 'Notification service is not configured.' }, 500);
    }
    
    if (!(await matchesSecret(request.headers.get('x-notification-secret') || '', env.BOOKING_NOTIFICATION_SECRET))) {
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
      const jobs = await rpc('claim_booking_notifications', {});
      if (!Array.isArray(jobs)) throw new Error('Notification database returned an invalid queue.');
      
      let failed = false;
      for (const job of jobs) {
        let delivered = false;
        try {
          if (!job.tourist_email || !job.notification_type) {
            throw new Error('The notification is incomplete.');
          }

          let subject = '';
          let htmlContent = '';

          switch (job.notification_type) {
            case 'approved':
              subject = 'Your Montalban booking has been approved';
              htmlContent = `<p>Your booking has been approved!</p>
<p>We will notify you once a guide has been assigned to your tour.</p>
<p>Thank you for choosing Montalban Navigator.</p>`;
              break;

            case 'assigned':
              if (!job.guide_name || !job.guide_contact?.trim()) {
                throw new Error('The assigned guide information is incomplete.');
              }
              subject = 'Your Montalban guide has been assigned';
              htmlContent = `<p>Your guide has been assigned!</p>
<p><strong>Guide:</strong> ${escapeHtml(job.guide_name)}<br>
<strong>Phone:</strong> ${escapeHtml(job.guide_contact)}</p>
<p>Contact your guide to confirm the tour details.</p>
<p>Thank you for choosing Montalban Navigator.</p>`;
              break;

            case 'rejected':
              subject = 'Your Montalban booking has been declined';
              const reason = job.rejection_reason || 'Your booking could not be accommodated at this time.';
              htmlContent = `<p>Unfortunately, your booking could not be approved.</p>
<p><strong>Reason:</strong> ${escapeHtml(reason)}</p>
<p>Please try booking another tour or contact us for more information.</p>
<p>Thank you for your interest in Montalban Navigator.</p>`;
              break;

            default:
              throw new Error(`Unknown notification type: ${job.notification_type}`);
          }

          const response = await fetchImpl('https://api.brevo.com/v3/smtp/email', {
            method: 'POST',
            headers: { 'api-key': env.BREVO_API_KEY, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              sender: { email: env.BREVO_SENDER_EMAIL, name: 'Montalban Navigator' },
              to: [{ email: job.tourist_email }],
              subject,
              htmlContent,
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
          console.error('Booking notification delivery failed:', error.message);
        }

        const recorded = await rpc('finish_booking_notification', {
          p_id: job.notification_id,
          p_claim_token: job.claim_token,
          p_delivered: delivered
        });

        if (recorded !== true) {
          failed = true;
          console.error('Booking notification claim was cancelled or expired before completion.');
        }
      }

      return jsonResponse({ ok: !failed }, failed ? 502 : 200);
    } catch (error) {
      console.error('Booking notification processing failed:', error.message);
      return jsonResponse({ ok: false, error: 'Notification processing failed.' }, 502);
    }
  };
}
