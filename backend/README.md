# Backend

The project uses Supabase Auth, Postgres, Row Level Security, and Edge Functions.
The browser uses only the publishable key from
`frontend/shared/config/supabase.public.js`; never put a service-role key in
frontend code.

## Account tally

To see accounts privately, open Supabase **SQL Editor**, paste and run
`database/account-report.sql` after the role migrations. It shows each Auth
email, linked account types, guide and resort application status, and totals.
An account can be counted in multiple types. "No linked role" does not prove
the account is a tourist; guest bookings and accounts without an email are not
included. The report does not show activity or grant access, and creates no
table or public API. Only trusted project administrators should run it or
handle its results.

To test in a disposable migrated Supabase database, replace the marker in
`database/account-report.test.sql` with the contents of the report and run
the combined SQL; its fixtures are rolled back.

## Database setup

Run these scripts in the Supabase SQL Editor in order:

1. `database/supabase-attractions-map.sql`
2. `database/fix-rls-and-shop-products.sql`
3. `database/unify-ids-and-guides.sql`
4. `database/security-lockdown.sql`
5. `database/local-roles-resorts.sql`
6. `database/resort-owner-listing-flow.sql`
7. `database/role-workflows.sql`
8. `database/guide-barangay.sql`
9. `database/resort-photos.sql`
10. `database/event-announcements.sql`
11. `database/showcases.sql`
12. `database/attraction-photos.sql`
13. `database/resort-profile.sql`
14. `database/shop-product-photos.sql`
15. `database/booking-exports.sql`
16. `database/guide-notifications.sql`

After these scripts, run `supabase db push` to apply the booking notification
queue migrations, including the trigger that queues approval emails. The
barangay admin browser must not write directly to the private notification
queue.

`resort-profile.sql` adds resort facilities, hours, Facebook link, house rules,
map pin and owner-managed closed dates. Closed dates take effect immediately
(no review) and the `secure-api` function rejects bookings on them, so deploy
the SQL before the updated function and portals.

The resort migrations add barangay and resort roles, service offerings, owner
approval, booking routing, and the associated RLS policies. Review the SQL
against the target project's existing schema before applying it.
New owners add services in their dashboard after municipal account approval,
then submit the listing for barangay review. Existing applications that already
include services retain their original listing review flow.
Apply `resort-owner-listing-flow.sql` before deploying the updated
`local-accounts` function so new registrations do not enter the old flow.
Tourist clients read approved resort snapshots through `public_resorts`; do
not grant table-wide public access to `resorts`, which stores the private owner
ID.

Resort photos use the private `resort-photos` Storage bucket. Owners can upload
JPEG, PNG, or WebP files up to 5 MB each, with up to five photos per listing.
Assigned barangay reviewers can see pending photos; visitors can access only
photos referenced by approved resorts. Deploy the SQL before the updated
portals. Failed uploads or listing submissions and later listing edits can leave
unreferenced objects in Storage; review them before removing them through the
Supabase Storage API or dashboard. Do not delete referenced photos.
`database/resort-photos.test.sql` exercises the Storage policies in a disposable
Supabase project after the migrations.

Event announcements are managed by Municipal Super Admins and are public until
their end time. The migration creates the `event-banners` public Storage bucket;
all images uploaded there are publicly retrievable, and only Municipal Super
Admins can upload or remove JPEG, PNG, or WebP banners up to 5 MB. Use only
images intended for public display. If a cleanup error is shown, remove the
unreferenced banner through Supabase Storage after confirming it is no longer
used. Apply the migration before deploying the updated portals.
`database/event-announcements.test.sql` checks announcement visibility and
municipal-only record access in a disposable Supabase project.

Showcase places are stored separately from bookable attractions. Visitors can
read their names, descriptions, and map pins; only Municipal Super Admins can
add, edit, or delete them. They have no booking or guide workflow. Apply
`showcases.sql` before publishing the updated portals.
`database/showcases.test.sql` checks public reads and municipal-only changes in
a disposable Supabase project.

Shop product photos use a public Storage bucket so published products can show
their images. Photos are publicly retrievable by direct URL as soon as uploaded,
including while a Barangay product awaits review. Only Municipal and Barangay
Admins can upload or remove JPEG, PNG, or WebP images up to 5 MB. Apply
`database/shop-product-photos.sql` before publishing the updated portals, then
run `database/shop-product-photos.test.sql` in a disposable project. Photos from
rejected proposals or deleted products remain in Storage; remove unused images
manually after confirming no approved product references them.
If uploads fail, check that `shop-product-photos` exists in the same Supabase
project used by the live site and that this migration has been applied there.

## Staff email OTP

The Barangay Admin, Guide, and Resort Owner portals use Supabase email OTP.
`supabase/config.toml` is configured for Brevo SMTP through
`SUPABASE_AUTH_SMTP_USER`, `SUPABASE_AUTH_SMTP_PASS`, and
`SUPABASE_AUTH_SMTP_SENDER_EMAIL`; keep all three values out of source
control. Codes expire after 10 minutes, and rapid resend attempts remain rate
limited. The hosted project's Magic Link template must contain `{{ .Token }}`
and must not contain `{{ .ConfirmationURL }}`. See the root README for local
credentials and hosted-dashboard setup. Provider quotas still apply even
though the previous two-emails-per-hour repository setting has been removed.

The role workflow migration keeps existing attractions and products intact.
Barangay admins submit new attractions and products for municipal approval and
edit their own published attractions. Attraction locations can be selected on
the map or entered as coordinates. Municipal admins can assign legacy
attractions to a barangay under Local admin; attractions without a barangay
remain visible but cannot receive new bookings. Attraction booking decisions
and guide assignments belong to barangay admins; municipal booking views are
read-only. When an attraction is assigned or moved to another barangay, its
existing bookings move with it. Unassigning an attraction stops new bookings
but leaves existing bookings with their last assigned barangay until it is
assigned again. Removing a guide returns assigned bookings for reassignment;
guides with confirmed or ongoing tours cannot be removed.
Apply the migration, deploy the updated `secure-api` function, and
publish the matching portal files together. Do not publish the updated portal
against a database that has not received the migration.

`database/role-workflows.test.sql` contains rollback-only fixtures for a
disposable test project. Run the migration and test in the same transaction
when previewing it; the test's final `rollback` undoes both.

`database/booking-exports.sql` adds a security-invoker function used by the
management portals to export one calendar month. The existing booking RLS
policies determine which rows each role receives. Run
`database/booking-exports.test.sql` after the migration in a disposable
project; it verifies Manila month boundaries and municipal, Barangay Admin,
and resort-owner scoping, then rolls back its fixtures.

Municipal admins assign one barangay to each guide in the Guides section.
Existing guides remain unassigned until updated and are not visible or
assignable to Barangay Admins until then. Barangay Admins can read approved
guides in their assigned areas and assign them only to bookings in the same
barangay. Run `database/guide-barangay.test.sql` in a disposable test project
after applying the migrations.

## Edge Functions

From the repository root, log in and link the Supabase CLI to the intended
project, then deploy:

```powershell
supabase functions deploy secure-api
supabase functions deploy local-accounts
supabase functions deploy guide-notifications
```

Keep `local-accounts` configured with `verify_jwt = false`: public resort-owner
signup verifies an email code inside the function, while staff-only operations
independently verify the caller's authenticated role. Do not remove those
in-function authorization checks. Deploy the updated function together with
the updated signup page; older clients cannot submit owner applications to
the new function. The Edge Functions use Supabase's server-side
environment; service-role credentials must never be exposed to the browser.

Applications created before email-code verification may have attacker-chosen
passwords on already-confirmed accounts. Have an authorized administrator
review and reverify affected owners, revoke suspicious sessions, and reset
credentials through a trusted process. The new signup flow does not remediate
existing accounts automatically.

Set `RECAPTCHA_ENABLED` consistently in the public frontend config and Supabase
secrets. If enabled, store `RECAPTCHA_SECRET_KEY` only in Supabase secrets.

## Assigned-guide emails

New attraction bookings verify the tourist's email with the Supabase Auth
six-digit code. When a barangay admin assigns or changes the guide, a private
database queue records the assignment. The worker emails the verified tourist
the guide's name and contact number. Old bookings without a verified email
remain valid but do not receive these messages. A missing guide number or a
failed email is logged and retried; ensure guide contact numbers are current.

The tourist email flow is controlled by `GUIDE_NOTIFICATION_ENABLED`
in `frontend/shared/config/supabase.public.js`. Apply
`database/guide-notifications.sql` before deploying `secure-api`, then
configure the Auth templates, worker and scheduler before enabling that flag
and publishing the updated tourist page. To avoid interrupting existing
bookings during rollout, temporarily set the Edge Function secret
`ALLOW_LEGACY_BOOKINGS=true`, deploy `secure-api`, then enable the frontend
flag and publish the tourist page. Once the new page is live, remove the
secret to require email verification. Older tourist clients cannot create
attraction bookings after that secret is removed. Resort bookings are unchanged.
The tourist page currently warns that guide contact emails are unavailable;
remove that warning after delivery is configured and verified.
Deploy `local-accounts` and the matching partner app together as well.

1. Configure both the Magic Link and Confirm Signup templates as described in
   the root README. Test a new tourist email and a new guide signup with the
   project's actual email-confirmation settings.
2. Enable Brevo transactional email, verify the sender, and create a **Brevo API
   key**. This is separate from the SMTP key used by Supabase Auth.
3. In Supabase Edge Function secrets, set `BREVO_API_KEY`,
   `BREVO_SENDER_EMAIL` (the verified sender), and `GUIDE_NOTIFICATION_SECRET`
   (a random secret of at least 32 characters). Never put these in source,
   client configuration, or a committed file.
4. Deploy `guide-notifications` with `verify_jwt = false` as configured.
   The function checks `GUIDE_NOTIFICATION_SECRET` itself.
5. Enable `pg_cron`, `pg_net`, and Vault. In the SQL Editor, replace the
   placeholders below with the project URL and the *same* worker secret; do
   not save the resulting SQL in the repository. Create each Vault secret
   once; use Vault's update function when rotating it.

```sql
select vault.create_secret('<PROJECT_URL>', 'guide_notifications_url');
select vault.create_secret('<WORKER_SECRET>', 'guide_notifications_secret');
select cron.schedule('guide-notifications', '* * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'guide_notifications_url')
      || '/functions/v1/guide-notifications',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-notification-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'guide_notifications_secret')
    ),
    body := '{}'::jsonb
  );
$$);
```

`pg_net` temporarily stores the worker secret in its request queue; restrict
database login access. Use a dedicated worker secret, not the service-role
key. Check Edge Function logs and the `guide_assignment_notifications` queue
for failed or pending jobs. Brevo can accept an email without guaranteeing
delivery; inspect its delivery logs as well. A retry after an ambiguous
provider response can produce a duplicate email after Brevo's idempotency
window. Reassigning a guide while an email is being sent is temporarily
blocked; retry shortly. Email providers can still deliver messages out of
order, so tourists should use the most recent assignment timestamp in the
message. An expired worker lease cannot prevent a stalled worker from sending
an older message. Test the complete flow with a real email before release.
`database/guide-notifications.test.sql` exercises the queue in a disposable
database after all migrations.

Booking approval emails use the separate `booking-notifications` Edge Function.
Set `BOOKING_NOTIFICATION_SECRET` (at least 32 characters), `BREVO_API_KEY`,
and `BREVO_SENDER_EMAIL` in Supabase Function secrets, then deploy it:

```powershell
supabase functions deploy booking-notifications
```

Enable `pg_cron`, `pg_net`, and Vault if they are not already enabled. Store the
project URL and the same dedicated worker secret in Vault, then schedule the
worker every minute in the SQL Editor:

```sql
select vault.create_secret('<PROJECT_URL>', 'booking_notifications_url');
select vault.create_secret('<BOOKING_NOTIFICATION_SECRET>', 'booking_notifications_secret');
select cron.schedule('booking-notifications', '* * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'booking_notifications_url')
      || '/functions/v1/booking-notifications',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-notification-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'booking_notifications_secret')
    ),
    body := '{}'::jsonb
  );
$$);
```

The existing `guide-notifications` queue and worker deliver guide name and
phone after assignment; do not also enqueue guide-assignment emails in
`booking_notifications`. Check both Edge Function logs, queue delivery status,
and Brevo delivery logs after a test booking.

For the full Netlify and Supabase launch checklist, see the root `README.md`.
