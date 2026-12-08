# Tourist Navigator Application

A multi-platform navigator for local tourist attractions in Montalban.

## Project structure

```text
apps/
  web/       Public, responsive tourist experience
  mobile/    Guide experience, designed mobile-first
  desktop/   Admin dashboard
frontend/
  shared/    Shared styles, browser logic, and public Supabase settings
    css/      Shared stylesheet
    js/       Shared application runtime
    config/   Public client configuration
  web/       Tourist portal assets and feature folders
  mobile/    Guide portal assets and feature folders
  desktop/   Admin portal assets and feature folders
backend/
  database/  Supabase SQL migrations
```

Feature JavaScript and tests live together under
`frontend/<platform>/features/<feature>`. Feature-owned styles live there too;
platform-wide styles and portal entry scripts stay under each platform's
`css/` and `js/` folders. Reusable styles and browser logic live in
`frontend/shared`.

Each portal loads the shared state module and its own portal entry script:

- `frontend/web/js/portal.js` contains the tourist map, attractions, booking,
  directions, and Mini Shop experience.
- `frontend/desktop/js/portal.js` contains attraction, transport, booking,
  guide, and admin shop management.
- `frontend/mobile/js/portal.js` contains guide schedules, assigned bookings,
  and visitor lists.

The shared [state.js](frontend/shared/js/state.js) contains shared storage,
state updates, and reusable data helpers. The shared CSS entry point is
[styles.css](frontend/shared/css/styles.css), which contains the foundation
and layout primitives. Each portal's `css/portal-components.css` contains
cross-feature styles; the guide authentication styles live with that feature.
The root `mobile/` and `desktop/` folders are local export folders for the
shareable APK and EXE; Git ignores them.

## Open an app

- [Web user app](apps/web/user.html)
- [Admin portal access](apps/desktop/admin-access.html)
- [Guide and resort owner access](apps/mobile/partner-access.html)
- [Mobile guide app](apps/mobile/guide.html)
- [Desktop admin app](apps/desktop/admin.html)
- [Barangay Admin portal](apps/desktop/barangay-admin.html)
- [Resort Owner portal](apps/desktop/resort-manager.html)

Open [the web landing page](apps/web/index.html) to enter the public web app.
It is responsive at phone, tablet, and desktop widths. Redirect templates live
in `scripts/redirects`; the web build publishes them at the original root URLs
so hosted bookmarks still work.

The tourist, partner, and admin portals do not link to one another. Staff can
still open their portal's direct browser URL. The Android package includes guide
and resort-owner pages; the desktop package includes municipal and barangay
admin pages. These navigation and packaging boundaries are not security controls:
Supabase authentication and row-level policies enforce data access.

Tourists can filter the attraction list by category, including resorts.
Barangay admins, resort owners, and guides see role-specific
overview counts; these are booking and tour counts, not live occupancy.

Each portal keeps its own browser login, so signing into another role does not
replace it. Existing users must sign in once after this change. Separate browser
profiles are still needed to use multiple accounts in the same portal.

## Deploy to Netlify

1. Push this repository to GitHub and import it into Netlify as a new site.
2. Leave the base directory blank. Netlify reads [netlify.toml](netlify.toml),
   builds the static site, and publishes `dist/netlify`.
3. Before launch, configure the Supabase URL and publishable key in
   `frontend/shared/config/supabase.public.js`, and deploy the Edge Function
   using the Supabase instructions below.
4. Open the Netlify site URL over HTTPS. The app pages and Leaflet tiles load
   from that hosted origin; the OpenStreetMap public tile service remains
   subject to its usage policy and availability.

The Netlify build copies only the app pages, app assets, shared frontend, and
security headers into its publish directory. It does not publish the Android
project, backend SQL, or Supabase function source.

## Prepare the Android partner app

The Android project opens the partner portal for guides and resort owners. It
uses the application ID `com.montalban.navigator.guide`; check this ID in Play
Console before the first release, since it cannot be changed for an existing app.

1. Install Node.js, Android Studio, and the Android SDK, then run `npm install`.
2. After your latest changes, run `npm run android:sync` to copy the current
   website files into the Android project.
3. Run `npm run mobile:android` to open the project in Android Studio. Test both
   roles on an Android device, including sign-in, signup, and account recovery.
4. Replace the template launcher icon and splash screen with your app branding.
   In Android Studio, use **Build > Generate Signed Bundle / APK** to create a
   signed Android App Bundle. Keep the upload keystore and passwords private and
   backed up; do not commit them to the repository.
5. Upload the signed `.aab` to Google Play Console, complete its store listing
   and required declarations, and submit it for review.

The native project is in `android-partners`; the separate `android` directory
is not used by these commands. The current guide confirmation and password
recovery links use the app's local web origin and are not usable from an email
app. Configure and test a hosted redirect or Android deep link before release,
including Supabase Auth's allowed redirect URLs. The app needs internet access
for its backend and externally hosted libraries.
The partner app can refresh with its button or by pulling down at the top of
the page, including while signed in. Refresh warns about unsaved changes;
Android's back button returns through dashboard tabs and visited pages.

## Prepare the iOS partner app

The iOS project uses the same guide and resort-owner portal and requires iOS
15 or later. On a Mac with Xcode, install Node.js and the project dependencies,
then run `npm run mobile:ios` to sync the web assets and open the project.
Select a signing team and test on an iPhone. An Apple Developer Program
membership is needed for TestFlight or App Store distribution.

The project is in `ios`. A signed iOS build cannot be produced on Windows.
Guide email confirmation and password recovery also need a hosted redirect or
iOS deep link before release; test both along with sign-in and signup.

## Build the Windows admin app

Run `npm install` and then `npm run build:desktop`. The Windows installer is
created in `dist/desktop`. The app opens the municipal and barangay admin
access page and requires internet access for Supabase and external assets.
The installer is unsigned, so Windows may display a security warning.
The app uses port 43172 on localhost; it reports an error if that port is in use.

## Supabase backend setup

1. Create a project at [Supabase](https://supabase.com).
2. Add the project URL and publishable/anon key to
   `frontend/shared/config/supabase.public.js`. Never put the service-role key
   in frontend code.
3. Run the SQL files in the order listed in [backend/README.md](backend/README.md)
   in the Supabase SQL Editor. These migrations create the portal tables, role
   scopes, and Row Level Security policies.
4. Assign the Municipal Super Admin role to one trusted account with a
   privileged server-side operation. For example, after creating the account,
   replace the email and run this in the Supabase SQL Editor:

   ```sql
   update auth.users
   set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb)
       || '{"role":"municipal_super_admin"}'::jsonb
   where email = 'admin@example.com';
   ```

   Do not allow users to edit their own app metadata.
   Once signed in, a Municipal Super Admin can create additional municipal or
   barangay admins under **Barangays and admins**. Municipal admins have full
   municipal permissions; share temporary passwords securely. Each barangay
   can have only one assigned Barangay Admin.
5. Link the Supabase CLI to the project and deploy both Edge Functions:

   ```powershell
   supabase login
   supabase link --project-ref <your-project-ref>
   supabase secrets set "RECAPTCHA_ENABLED=false"
   supabase functions deploy secure-api
   supabase functions deploy local-accounts
   ```

   `local-accounts` supports owner signup using an email code, so its function
   JWT setting must remain disabled as configured; the function verifies the
   email code itself and privileged staff actions verify the caller's role.
   Redeploy `local-accounts` when publishing the municipal account form.
   `secure-api` is public and
   validates booking fields and terms. CAPTCHA is disabled by default, which
   leaves booking more exposed to automated spam. To enable it, set
   `RECAPTCHA_ENABLED=true` in the frontend config and Supabase secrets, set
   `RECAPTCHA_SECRET_KEY` only in Supabase secrets, and redeploy `secure-api`.
   Include the hosted domain in the CAPTCHA provider's allowed domains.

6. Configure Supabase Auth's site URL and redirect URLs for the Netlify site.
   Test the four portal roles: Municipal Super Admin, Barangay Admin, Resort
   Owner, and Tourist.

### Brevo codes for staff login

Barangay Admin, Guide, and Resort Owner login uses a fresh six-digit Supabase
email OTP. Resort-owner applications also require an email code before they
are submitted and no longer ask for a password.

For local or self-hosted Supabase, create a Brevo account, add and verify the
sending domain, create a sender email, and generate an SMTP key in
**SMTP & API > SMTP**. Do not use a Brevo API key as the SMTP password. Set
the Brevo login, SMTP key, and verified sender in the environment that starts
Supabase:

```powershell
$env:SUPABASE_AUTH_SMTP_USER = "<brevo-account-login-email>"
$env:SUPABASE_AUTH_SMTP_PASS = "<brevo-smtp-key>"
$env:SUPABASE_AUTH_SMTP_SENDER_EMAIL = "no-reply@your-verified-domain.example"
supabase stop
supabase start
```

For the hosted Supabase project, open **Authentication > SMTP Settings** and
set:

- Host: `smtp-relay.brevo.com`
- Port: `587`
- Username: Brevo account login email
- Password: Brevo SMTP key
- Sender email: the verified Brevo sender on your domain
- Sender name: `Montalban Navigator`
- Minimum interval per user: at least `30` seconds

Then open **Authentication > Email Templates > Magic Link** and paste the
subject and body from `supabase/templates/magic-link.html`, preserving
`{{ .Token }}` and removing `{{ .ConfirmationURL }}`. This is the step that
changes the received message from a login link into a six-digit code.
Also paste `supabase/templates/confirmation.html` into **Confirm Signup**:
it retains `{{ .ConfirmationURL }}` for new guide signups and provides
`{{ .Token }}` for new tourist OTP accounts when email confirmation is enabled.
Test both paths with the hosted project's confirmation settings.
`config.toml` configures local/self-hosted Supabase only; it does not update
hosted dashboard settings automatically.

The repository raises the configurable hourly allowance to 500 while retaining
a 30-second resend guard. Supabase raises the hosted default only after custom
SMTP is enabled. Brevo has its own account and daily sending quota; no external
provider offers unlimited transactional email. Never expose the SMTP key in
frontend code, Netlify environment variables, SQL, or committed files.

Resort owners self-register, but cannot access owner tools until approved by a
Municipal Super Admin. Barangay Admins review resort listings and edits for
their assigned area. Resort requests are manually accepted or declined by the
owner; payments and live availability are not included.
The resort dashboard has Listing and Bookings tabs. Owners can add up to five
photos (JPEG, PNG or WebP, 5 MB each) and manage services; approved photos are
shown to tourists. See [backend setup](backend/README.md) for Storage setup.
Booking decisions do not automatically send SMS notifications.

Municipal Super Admins assign each guide to one barangay in the Guides section.
Existing guides are unassigned until updated; Barangay Admins can access and
assign approved guides only within their assigned barangays.
The attraction booking email flow verifies the tourist's email and,
once a guide is assigned, sends the guide's name and phone number. It requires
the database migration, scheduled worker, and Brevo transactional-email
setup described in [backend setup](backend/README.md#assigned-guide-emails).
Older tourist clients cannot create attraction bookings once the temporary
legacy-booking setting is removed.

When no Supabase connection is configured, the app falls back to IndexedDB in the browser. New installations start empty; admins can add attractions, guides, bookings, and shop products from the portals.
