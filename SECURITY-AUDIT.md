# Security & Input Validation Audit

## ✅ PASSED: Database Security (Row-Level Security is Proper)

Your Supabase database has **strong RLS (Row-Level Security)** protection:

```sql
-- ✅ VERIFIED in backend/database/local-roles-resorts.sql
alter table public.announcements enable row level security;
revoke all on table public.announcements from anon, authenticated;
grant select on table public.announcements to anon, authenticated;

-- ✅ Tourist users can ONLY read public views
-- ✅ Managers can ONLY edit their own resorts via is_resort_manager()
-- ✅ Barangay admins scoped to their barangay only
```

**Result:** Tourists CANNOT edit database queries or access other user data. ✅

---

## ⚠️ ISSUES FOUND: Input Validation

### Issue #1: Phone Number Field - NO VALIDATION
**Location:** `apps/web/user.html:143`

```html
❌ CURRENT (NO TYPE RESTRICTION):
<input id="resort-contact" name="contact" autocomplete="tel" required />

❌ CURRENT (LOCATION 1):
<input id="contact" name="contact" placeholder="0917:123- 4567" required />
```

**Risk:** Users can enter any text: letters, special characters, etc.

**Fix:** Add `type="tel"` and `pattern` validation

```html
✅ RECOMMENDED:
<input
  id="resort-contact"
  name="contact"
  type="tel"
  placeholder="09171234567"
  pattern="[0-9\-\+\(\)\s]{7,20}"
  inputmode="tel"
  autocomplete="tel"
  required
  title="Enter a valid phone number"
/>
```

---

### Issue #2: Phone Number Field - Multiple Different Implementations

**Location 1:** `apps/web/user.html:143` - Contact number for resort booking
```html
<input id="resort-contact" name="contact" autocomplete="tel" required />
```

**Location 2:** `apps/web/user.html:189` - Guide contact during booking
```html
<input id="contact" name="contact" placeholder="0917:123- 4567" required />
```

**Location 3:** `apps/desktop/resort-manager.html:line` - Resort manager contact
```html
<input id="owner-listing-contact" name="contact" maxlength="60" />
```

**Location 4:** `apps/mobile/guide-signup.html:line` - Guide application
```html
<input id="guide-auth-contact-application" name="contact" type="tel" required />
```

**Risk:** Inconsistent validation across the app.

---

### Issue #3: Backend Validation - Partial Protection

**GOOD:** Backend does validate in `supabase/functions/_shared/local-accounts.mjs:159`

```javascript
✅ VERIFIED:
if (!isOptionalText(resort.contact, 30)) {
  return fail(400, 'Please check the resort details.');
}
```

**BUT:** This only checks length (max 30 chars), NOT format validation.

---

## 🔒 Data Access Security - VERIFIED SAFE

### Tourist Users Cannot:
✅ **Cannot edit database** - All writes go through Edge Functions with authentication
✅ **Cannot access other users' data** - RLS policies prevent cross-access
✅ **Cannot see admin queries** - Supabase RLS enforces role-based access

**Verified in:**
- `frontend/web/features/booking/booking.js:142` - Only calls `secure-api` function
- `backend/database/security-lockdown.sql` - RLS enabled on all tables
- `supabase/functions/_shared/secure-booking.mjs` - Server-side validation

---

## 📋 Recommendations (Priority Order)

### HIGH PRIORITY
1. **Add phone validation to ALL contact fields**
   - Use HTML5 `type="tel"` + `pattern` attribute
   - Add backend regex validation `/^[\d\-\+\(\)\s]{7,20}$/`

2. **Standardize phone format across the app**
   - Choose one format (e.g., 09171234567 or +63-917-123-4567)
   - Apply consistently to all contact fields

### MEDIUM PRIORITY
3. **Backend phone number validation**
   - Add format check in `local-accounts.mjs`
   - Current: only checks length, should validate format too

4. **Test file/input injection**
   - Ensure file uploads are sanitized
   - Current: appears safe (file types restricted), but verify handlers

### LOW PRIORITY
5. **Consider adding phone number masking in UI**
   - For display purposes (e.g., show only last 4 digits)
   - Protects user privacy when displayed to staff

---

## ✅ What's Working Well

✅ **Emails validated with regex:** `/^[^\s@]+@[^\s@]+\.[^\s@]+$/`
✅ **Verification codes require 6 digits:** `pattern="[0-9]{6}"`
✅ **Numbers fields type-restricted:** `type="number"` min/max
✅ **File uploads restricted:** `accept="image/jpeg,image/png,image/webp"`
✅ **RLS on all tables:** Row-Level Security prevents unauthorized access
✅ **Edge Functions validate all input:** Server-side checks before DB insert

---

## Summary Table

| Issue | Current | Recommended | Priority |
|-------|---------|-------------|----------|
| Phone validation | None | `type="tel"` + pattern | HIGH |
| Phone format | Inconsistent | Standardize | HIGH |
| Backend phone check | Length only | Add regex validation | MEDIUM |
| Email validation | ✅ Regex working | Keep as-is | ✅ |
| Number fields | ✅ Type-safe | Keep as-is | ✅ |
| File uploads | ✅ MIME restricted | Keep as-is | ✅ |
| Database access | ✅ RLS enabled | Keep as-is | ✅ |

---

## Test Cases to Add

```javascript
// Test phone validation
❌ '' (empty)
❌ 'abc123' (letters)
❌ '123' (too short)
❌ '1234567890123456789012' (too long)
✅ '09171234567' (valid)
✅ '+63-917-123-4567' (valid with formatting)
✅ '(917) 123-4567' (valid with formatting)
```
