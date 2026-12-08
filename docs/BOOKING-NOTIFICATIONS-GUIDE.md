# Booking Notifications & Real-Time Updates Implementation Guide

## Overview

This implementation adds two critical features to the Tourist Navigator application:

1. **Tourist Notifications**: Automated emails notifying tourists when their bookings are:
   - Approved by the barangay admin
   - Rejected with a reason
   - Assigned to a guide

2. **Real-Time Admin Dashboard**: The admin portal automatically refreshes when data changes without requiring page reload or re-login.

## Architecture

### 1. Database Layer

#### New Table: `booking_notifications` 
Located in `/supabase/migrations/20261208_add_booking_notifications.sql`

```sql
CREATE TABLE booking_notifications (
  id uuid PRIMARY KEY,
  booking_id text NOT NULL (FK to bookings),
  tourist_email text,
  notification_type text (approved | assigned | rejected),
  rejection_reason text (for rejection only),
  guide_name text,
  guide_contact text,
  created_at timestamptz,
  claim_token uuid (for async processing),
  claimed_at timestamptz,
  delivered boolean,
  delivered_at timestamptz
)
```

#### RPC Functions Created:
- `claim_booking_notifications()`: Retrieves undelivered notifications from the queue
- `finish_booking_notification()`: Marks notification as delivered

### 2. Frontend Changes

#### Barangay Admin Portal (`/frontend/desktop/js/barangay-admin.js`)

**New Features:**
- **Reject with Reason**: Changed rejection button to `data-booking-reject` which prompts admin for a reason
- **Notification Creation**: When booking is approved/rejected/guide assigned, a notification record is inserted
- **Real-Time Updates**: Subscribes to real-time booking changes via Supabase

**Key Functions Modified:**
```javascript
renderBookings(bookings, attractions, guides) {
  // Changed: data-booking-decision="Rejected" → data-booking-reject
  // Now prompts for rejection reason before updating
  
  // New: Creates booking_notifications record for:
  // - Approval notification
  // - Rejection notification (with reason)
  // - Guide assignment notification
}
```

**Real-Time Subscription:**
```javascript
subscribeToRealtimeUpdates((table, payload) => {
  if (table === 'bookings') {
    loadDashboard(); // Auto-refresh dashboard
  }
});
```

#### Municipal Admin Portal (`/frontend/desktop/js/portal.js`)

**New Features:**
- Real-time subscription to bookings and guides tables
- Auto-refresh when guides are added/removed or bookings change
- Maintains existing visibility-based refresh as fallback

**Changes:**
```javascript
subscribeToRealtimeUpdates((table, payload) => {
  if (['bookings', 'guides'].includes(table)) {
    loadState().then(state => {
      appState = state;
      renderApp(state);
    });
  }
});
```

#### Shared State Module (`/frontend/shared/js/state.js`)

**New Functions:**
- `subscribeToRealtimeUpdates(onUpdate)`: Sets up Supabase real-time listeners
  - Subscribes to `bookings` table changes
  - Subscribes to `guides` table changes
  - Calls `onUpdate(table, payload)` when changes occur

- `unsubscribeFromRealtimeUpdates()`: Removes all real-time subscriptions
  - Called on logout to prevent memory leaks

### 3. Backend Notification Service

#### New Function Module: `/supabase/functions/_shared/booking-notifications.mjs`

**Features:**
- Processes booking notifications from the queue
- Sends emails via Brevo (SendinBlue) API
- Handles three notification types:
  - `approved`: "Your booking has been approved, waiting for guide assignment"
  - `assigned`: "Your guide has been assigned" (includes guide name and phone)
  - `rejected`: "Your booking has been declined" (includes rejection reason)

#### New Function Endpoint: `/supabase/functions/booking-notifications`

**Configuration:**
```toml
[functions.booking-notifications]
verify_jwt = false
```

**Environment Variables Needed:**
- `SUPABASE_URL`: Supabase project URL
- `SUPABASE_SERVICE_ROLE_KEY`: Service role key for database access
- `BOOKING_NOTIFICATION_SECRET`: Secret key for authentication (min 32 chars)
- `BREVO_API_KEY`: Email provider API key
- `BREVO_SENDER_EMAIL`: Email address to send from

## Implementation Workflow

### Tourist Booking Approval Flow:

1. **Barangay Admin approves booking**
   ```
   Admin clicks "Approve" button
   ↓
   barangay-admin.js calls:
   - UPDATE bookings SET status = 'Approved'
   - INSERT INTO booking_notifications (type: 'approved')
   ↓
   Real-time listener detects change
   ↓
   Dashboard auto-refreshes (no reload needed!)
   ↓
   Scheduled job calls booking-notifications function
   ↓
   Email sent to tourist
   ```

2. **Admin assigns a guide**
   ```
   Admin selects guide from dropdown
   ↓
   barangay-admin.js calls:
   - UPDATE bookings SET guide_id, assignedGuide, status = 'Assigned'
   - INSERT INTO booking_notifications (type: 'assigned', guide_name, guide_contact)
   ↓
   Real-time listener detects change
   ↓
   Dashboard auto-refreshes
   ↓
   Email sent to tourist with guide contact info
   ```

3. **Admin rejects booking with reason**
   ```
   Admin clicks "Decline with reason"
   ↓
   Prompt appears asking for rejection reason
   ↓
   barangay-admin.js calls:
   - UPDATE bookings SET status = 'Rejected'
   - INSERT INTO booking_notifications (type: 'rejected', reason: '<reason>')
   ↓
   Real-time listener detects change
   ↓
   Dashboard auto-refreshes
   ↓
   Email sent to tourist with reason
   ```

## Configuration Steps

### 1. Set Environment Variables

Add these to your Supabase project settings:
```bash
BOOKING_NOTIFICATION_SECRET=<generate_secure_random_32char_string>
# Keep the existing ones:
GUIDE_NOTIFICATION_SECRET=...
BREVO_API_KEY=...
BREVO_SENDER_EMAIL=...
```

### 2. Apply Database Migration

```bash
supabase db push
# This creates:
# - booking_notifications table
# - claim_booking_notifications() function
# - finish_booking_notification() function
```

### 3. Deploy Functions

```bash
supabase functions deploy booking-notifications
# If updating guide-notifications with new config:
supabase functions deploy guide-notifications
```

### 4. Configure Scheduled Job (Optional but Recommended)

Set up a cron job to call the booking-notifications endpoint every 5-10 minutes:
```bash
# Example using Supabase scheduled functions or external cron service
POST https://your-project.supabase.co/functions/v1/booking-notifications
Header: x-notification-secret: <BOOKING_NOTIFICATION_SECRET>
```

## Testing

### Unit Tests
```bash
npm run test -- booking-notifications.test.mjs
```

### Manual Testing

1. **Test Approval Notification:**
   - Create a new booking in the app
   - Approve it from barangay admin portal
   - Verify email is received by tourist
   - Verify dashboard refreshed without page reload

2. **Test Rejection with Reason:**
   - Create a new booking
   - Click "Decline with reason"
   - Enter a reason (e.g., "No available guides")
   - Verify email includes the reason
   - Verify booking status changed to "Rejected"

3. **Test Guide Assignment:**
   - Create and approve a booking
   - Assign a guide from dropdown
   - Verify tourist email includes guide name and phone
   - Verify booking status changed to "Assigned"

4. **Test Real-Time Refresh:**
   - Open admin portal in one window
   - Open another window/tab with same portal
   - Create a booking in app
   - Both admin windows should update automatically without refresh

## Troubleshooting

### Notifications Not Sending

1. Check Brevo API key is valid
2. Verify booking_notifications table has rows with `delivered = false`
3. Check browser console for errors in `subscribeToRealtimeUpdates()`
4. Verify BOOKING_NOTIFICATION_SECRET matches what's sent in HTTP header

### Dashboard Not Refreshing Real-Time

1. Check browser console for Supabase connection errors
2. Verify real-time is enabled in Supabase project settings
3. Check that user role is not 'anon' (subscriptions only for authenticated users)
4. Verify firewall/proxy doesn't block WebSocket connections

### Emails Sending But Status Not Updating

1. Check database constraints on booking_notifications
2. Verify finish_booking_notification() is being called
3. Check Supabase logs for function errors

## Future Enhancements

1. **SMS Notifications**: Add phone number field and SMS capability
2. **Notification Preferences**: Let tourists choose communication method
3. **Reminder Emails**: Send reminder day before tour
4. **Guide Notifications**: Notify guides when assigned (separate queue)
5. **Webhook Integration**: Allow external systems to track booking status
6. **Notification History**: UI to see past notifications in tourist portal

## Files Changed/Created

### New Files:
- `/supabase/migrations/20261208_add_booking_notifications.sql`
- `/supabase/functions/_shared/booking-notifications.mjs`
- `/supabase/functions/booking-notifications/index.ts`
- `/frontend/desktop/js/booking-notifications.test.mjs`

### Modified Files:
- `/supabase/config.toml` - Added booking-notifications function config
- `/frontend/desktop/js/barangay-admin.js` - Added notification creation + real-time
- `/frontend/desktop/js/portal.js` - Added real-time subscriptions
- `/frontend/shared/js/state.js` - Added subscription functions

## Related Documentation

- [Supabase Real-Time Documentation](https://supabase.com/docs/guides/realtime)
- [Brevo Email API](https://developers.brevo.com/docs)
- [Current Tourist Navigator Architecture](../ARCHITECTURE-DIAGRAM.md)
