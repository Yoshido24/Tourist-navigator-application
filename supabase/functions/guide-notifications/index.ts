import { createGuideNotificationHandler } from '../_shared/guide-notifications.mjs';

Deno.serve(createGuideNotificationHandler({
  env: {
    SUPABASE_URL: Deno.env.get('SUPABASE_URL'),
    SUPABASE_SERVICE_ROLE_KEY: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
    GUIDE_NOTIFICATION_SECRET: Deno.env.get('GUIDE_NOTIFICATION_SECRET'),
    BREVO_API_KEY: Deno.env.get('BREVO_API_KEY'),
    BREVO_SENDER_EMAIL: Deno.env.get('BREVO_SENDER_EMAIL')
  }
}));
