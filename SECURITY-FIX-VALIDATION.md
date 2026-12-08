# Security Fix: Phone Number Input Validation

## ✅ FIXED: Input Validation

### Changes Made:

#### 1. Frontend HTML Validation - All contact fields updated

**Pattern:** `[\d\-\+\(\)\s]{7,20}` - Allows digits, dashes, plus, parentheses, spaces (7-20 chars)

**Files Updated:**
- ✅ `apps/web/user.html` - Resort booking contact (line 143)
- ✅ `apps/web/user.html` - Attraction booking contact (line 191)
- ✅ `apps/desktop/resort-signup.html` - Owner contact (line 40)
- ✅ `apps/desktop/resort-manager.html` - Resort listing contact (line 112)
- ✅ `apps/mobile/guide-signup.html` - Guide contact application (line 50)

**New HTML attributes added:**
```html
<input
  type="tel"                          <!-- HTML5 type -->
  inputmode="tel"                     <!-- Mobile keyboard -->
  placeholder="09171234567"           <!-- Example format -->
  pattern="[\d\-\+\(\)\s]{7,20}"      <!-- Regex validation -->
  title="Enter a valid phone number"  <!-- Error message -->
/>
```

#### 2. Backend Server Validation - Supabase Edge Functions

**File:** `supabase/functions/_shared/local-accounts.mjs`
- Added: `const PHONE_PATTERN = /^[\d\-\+\(\)\s]{7,20}$/;`
- Added: `const isValidPhone = (value) => value === undefined || value === null || (typeof value === 'string' && PHONE_PATTERN.test(value.trim()));`
- Updated validation checks for `body.contact` and `resort.contact`

**File:** `supabase/functions/_shared/secure-booking.mjs`
- Added: `const PHONE_PATTERN = /^[\d\-\+\(\)\s]{7,20}$/;`
- Added phone validation check after form field validation
- Returns error: `'Please enter a valid phone number.'` if invalid

### Validation Rules:

✅ **Accepts:**
- `09171234567` (10 digits, Philippine format)
- `+63-917-123-4567` (with country code and dashes)
- `0917-123-4567` (with dashes)
- `(917) 123-4567` (with parentheses)
- `0917 123 4567` (with spaces)

❌ **Rejects:**
- `abc123` (letters)
- `9171234567abc` (mixed with letters)
- `123` (too short, min 7 chars)
- `12345678901234567890123` (too long, max 20 chars)
- Empty string

---

## ✅ DATABASE SECURITY VERIFIED

### Tourist Pages Cannot Edit Database

**How it works:**
1. Tourist users can only access the **public portal** (`apps/web/`)
2. All database operations go through **Supabase Edge Functions**
3. Edge Functions run with **Service Role** (backend only, not user auth)
4. Row-Level Security (RLS) prevents unauthorized data access

**Example Flow:**
```
Tourist Phone Number Input
  ↓
HTML validation (type="tel" + pattern)
  ↓
Frontend JS submission to secure-api function
  ↓
Backend function validates phone format (PHONE_PATTERN)
  ↓
Backend inserts booking with RLS check
  ↓
✅ Tourist can only see/edit their own booking
✅ Cannot access other users' data
✅ Cannot access admin queries
```

**Verified in:**
- ✅ `backend/database/security-lockdown.sql` - RLS enabled
- ✅ `backend/database/local-roles-resorts.sql` - Role-based policies
- ✅ `supabase/functions/_shared/secure-booking.mjs` - Server-side auth check
- ✅ `frontend/web/features/booking/booking.js` - Calls secure function only

---

## Testing Checklist

### Manual Testing

- [ ] Try entering letters in phone field (should be rejected by browser)
- [ ] Try entering a 3-digit number (should be rejected by browser)
- [ ] Try entering a valid number like `09171234567` (should accept)
- [ ] Check developer console - confirm Edge Function is called
- [ ] Try intercepting request - verify phone validation happens server-side too

### Edge Cases to Test

```javascript
// Valid inputs that should work:
✅ '09171234567'
✅ '+63-917-123-4567'
✅ '0917-123-4567'
✅ '(0917) 123-4567'
✅ '0917 123 4567'

// Invalid inputs that should fail:
❌ ''
❌ 'abcdefgh'
❌ '123'
❌ '+1 (not enough digits)'
```

### Automated Tests

Run test suites to ensure no regression:
```bash
npm test supabase/functions/_shared/local-accounts.test.mjs
npm test supabase/functions/_shared/secure-booking.test.mjs
```

---

## Security Summary

| Check | Before | After | Status |
|-------|--------|-------|--------|
| Frontend phone validation | ❌ None | ✅ HTML5 pattern | FIXED |
| Backend phone validation | ❌ Length only | ✅ Format + length | FIXED |
| Tourist database access | ✅ RLS enabled | ✅ RLS enabled | VERIFIED |
| Booking security | ✅ Server-side check | ✅ + phone validation | ENHANCED |

---

## Related Files

- Audit report: `SECURITY-AUDIT.md`
- Database schema: `backend/database/`
- Frontend code: `apps/web/`, `apps/mobile/`, `apps/desktop/`
- Backend functions: `supabase/functions/_shared/`
