# Booking Notifications - Quick Reference

## What Was Added

### 1. **Tourist Notifications** 📧
When admins approve, reject, or assign guides to bookings, tourists automatically receive emails:
- ✅ Approval: "Your booking has been approved!"
- ❌ Rejection: "Your booking has been declined. Reason: [admin's reason]"
- 👤 Assignment: "Your guide is [name]. Contact: [phone]"

### 2. **Real-Time Admin Dashboard** 🔄
Admin portals now auto-refresh when data changes:
- No need to refresh page or re-login
- When a booking changes, dashboard updates instantly
- When guides are added/removed, dashboard updates instantly

## For Barangay Admins

### Approving a Booking
1. Click **Approve** button
2. Tourist automatically gets email notification
3. Dashboard updates instantly

### Rejecting a Booking
1. Click **Decline with reason**
2. Enter reason (e.g., "No guides available", "Date not available")
3. Tourist gets email with your reason
4. Dashboard updates instantly

### Assigning a Guide
1. After approval, select guide from dropdown
2. Click **Save guide assignment**
3. Tourist gets email with guide's name and phone
4. Guide can reach out to tourist
5. Dashboard updates instantly

## For Developers

### Database Tables
- `booking_notifications` - Queue for all notifications

### Functions
- `/supabase/functions/booking-notifications` - Sends tourist emails

### Environment Variables Needed
```
BOOKING_NOTIFICATION_SECRET=<32-char-random-string>
BREVO_API_KEY=<your-brevo-api-key>
BREVO_SENDER_EMAIL=<noreply@montalban.com>
```

### Key Files
| File | Purpose |
|------|---------|
| `/supabase/migrations/20261208_add_booking_notifications.sql` | Database schema |
| `/supabase/functions/_shared/booking-notifications.mjs` | Email logic |
| `/frontend/desktop/js/barangay-admin.js` | Admin UI + notifications |
| `/frontend/shared/js/state.js` | Real-time subscriptions |

## Deployment Checklist

- [ ] Set environment variables in Supabase
- [ ] Run `supabase db push` to create tables
- [ ] Deploy booking-notifications function: `supabase functions deploy booking-notifications`
- [ ] Test: Create booking → Approve → Check email
- [ ] Test: Create booking → Decline with reason → Check email
- [ ] Test: Assign guide → Check email includes guide contact
- [ ] Verify dashboard refreshes real-time (open in 2 browser windows)

## Testing Commands

```bash
# Run tests
npm test -- booking-notifications.test.mjs

# Check database migration
supabase db status

# View function logs
supabase functions list
supabase functions delete booking-notifications  # if needed to redeploy
supabase functions deploy booking-notifications
```

## Common Issues & Fixes

| Issue | Fix |
|-------|-----|
| Notifications not sending | Check BREVO_API_KEY and BOOKING_NOTIFICATION_SECRET |
| Dashboard not updating real-time | Refresh page, check browser console for errors |
| Emails going to spam | Verify BREVO_SENDER_EMAIL is whitelisted |
| Bookings table not auto-subscribing | Verify user is logged in (not 'anon' role) |

## Support Files

📖 Full guide: `/docs/BOOKING-NOTIFICATIONS-GUIDE.md`

## Next Steps

1. Update your status page to show "Notifications" as working ✓
2. Consider adding SMS notifications (phone field in tourists)
3. Add notification history view in tourist portal
4. Set up reminder emails for day-before tour confirmation
