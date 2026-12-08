import { createBookingNotificationHandler } from '../_shared/booking-notifications.mjs';

Deno.serve(createBookingNotificationHandler({
  env: {
    SUPABASE_URL: Deno.env.get('SUPABASE_URL'),
    SUPABASE_SERVICE_ROLE_KEY: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
    BOOKING_NOTIFICATION_SECRET: Deno.env.get('BOOKING_NOTIFICATION_SECRET'),
    BREVO_API_KEY: Deno.env.get('BREVO_API_KEY'),
    BREVO_SENDER_EMAIL: Deno.env.get('BREVO_SENDER_EMAIL')
  }
}));
