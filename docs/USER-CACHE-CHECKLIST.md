# User Cache Implementation Checklist

## Quick Start - 5 Steps

### Step 1: Add CSS and Scripts ✓
Add these files to your HTML `<head>`:
```html
<link rel="stylesheet" href="../../frontend/shared/css/user-cache.css" />
```

Add these scripts before your auth script (in order):
```html
<script src="../../frontend/shared/js/user-cache.js"></script>
<script src="../../frontend/shared/js/auto-login.js"></script>
<script src="../../frontend/shared/js/email-otp-login.js"></script>
```

**Files Created:**
- ✅ `frontend/shared/js/user-cache.js` - Core caching logic
- ✅ `frontend/shared/js/auto-login.js` - Auto-login helpers
- ✅ `frontend/shared/css/user-cache.css` - Styling
- ✅ `frontend/shared/js/user-cache.test.mjs` - Unit tests (passing ✓)

### Step 2: Update HTML Form
Wrap email input in a container for suggestions:
```html
<div data-cached-suggestions>
  <input id="email" type="email" required />
  <div id="cached-suggestions" class="cache-suggestions-list" hidden></div>
</div>
```

Add optional info banner (for guides):
```html
<div id="cached-login-info" class="cached-login-info" hidden>
  <span class="cached-login-info-icon">ℹ️</span>
  <span>Your account is cached. Skip verification by selecting your email below.</span>
  <button type="button" class="cached-login-info-close" aria-label="Close">×</button>
</div>
```

**Updated Files:**
- ✅ `apps/mobile/guide-login.html` - Integrated suggestions & info banner

### Step 3: Setup Email Suggestions
In your login script:
```javascript
window.UserCache.setupCachedEmailSuggestions(
  document.getElementById('email'),
  document.getElementById('cached-suggestions'),
  async (email) => {
    // Handle email selection - attempt quick login
    const session = await window.AutoLogin.attemptCachedAutoLogin(
      supabaseClient, 
      email
    );
    if (session) {
      window.location.href = 'dashboard.html';
    } else {
      // No cache, proceed with OTP
      document.getElementById('email').value = email;
      submitForm();
    }
  }
);
```

**Updated Files:**
- ✅ `frontend/mobile/features/auth/guide-login.js` - Integrated quick login

### Step 4: Session Caching (Auto)
The OTP verification automatically caches sessions:
```javascript
// This is already added to email-otp-login.js
// Sessions are automatically cached after successful verification
// No additional code needed!
```

**Updated Files:**
- ✅ `frontend/shared/js/email-otp-login.js` - Added auto-caching on verification

### Step 5: Testing
Run the test suite:
```bash
node frontend/shared/js/user-cache.test.mjs
```

**Status:** ✅ All 10 tests passing

---

## Implementation by Page

### For Each Login Page

#### 1. Add Resources
- [ ] Add `user-cache.css` link
- [ ] Add `user-cache.js` script
- [ ] Add `auto-login.js` script
- [ ] Keep `email-otp-login.js` last (before page script)

#### 2. Update HTML
- [ ] Wrap email input in `data-cached-suggestions` div
- [ ] Add `cache-suggestions-list` div below email input
- [ ] Add info banner (optional)

#### 3. Setup in JavaScript
- [ ] Call `setupCachedEmailSuggestions()` with email input and suggestions container
- [ ] Show/hide info banner based on `userCache.getCachedEmails()`
- [ ] Handle quick login when user selects cached email

#### 4. Verify
- [ ] Email suggestions appear on focus
- [ ] Clicking suggestion fills email field
- [ ] Selecting cached email auto-logs in
- [ ] Non-cached emails proceed to OTP flow
- [ ] Sessions persist across browser sessions

---

## Checklist for All Authentication Pages

### Mobile/Web Login Pages
- [ ] `apps/mobile/guide-login.html` - **✅ DONE**
- [ ] `apps/mobile/partner-access.html` - TODO
- [ ] `apps/web/user.html` - TODO
- [ ] `apps/desktop/admin.html` - TODO

### Implementation Steps Per Page
For each uncompleted page:

1. **Update HTML:**
   ```bash
   # 1. Add stylesheet link to <head>
   <link rel="stylesheet" href="../../frontend/shared/css/user-cache.css" />
   
   # 2. Update email input HTML (find email input, wrap it)
   <div data-cached-suggestions>
     <input id="[your-email-id]" type="email" required />
     <div id="[unique-suggestions-id]" class="cache-suggestions-list" hidden></div>
   </div>
   
   # 3. Add script tags before page script
   <script src="../../frontend/shared/js/user-cache.js"></script>
   <script src="../../frontend/shared/js/auto-login.js"></script>
   <script src="../../frontend/shared/js/email-otp-login.js"></script>
   ```

2. **Update JavaScript:**
   ```javascript
   // In your page's login setup function:
   
   // Setup suggestions
   window.UserCache.setupCachedEmailSuggestions(
     document.getElementById('[your-email-id]'),
     document.getElementById('[unique-suggestions-id]'),
     async (email) => {
       // On email selection, try cached login
       const session = await window.AutoLogin.attemptCachedAutoLogin(
         supabaseClient, 
         email
       );
       if (session) {
         // Auto-login successful
         window.location.href = '[dashboard-url]';
       } else {
         // No cache, need OTP - fill email and submit form
         document.getElementById('[your-email-id]').value = email;
         document.getElementById('[your-form-id]').dispatchEvent(new Event('submit'));
       }
     }
   );
   
   // Show info banner if cached emails exist
   const cachedInfo = document.getElementById('[info-banner-id]');
   if (cachedInfo && window.userCache) {
     const cached = window.userCache.getCachedEmails();
     cachedInfo.hidden = cached.length === 0;
   }
   ```

3. **Test:**
   - [ ] Form displays email suggestions on focus
   - [ ] Clicking suggestion fills field and auto-logs in
   - [ ] New email proceeds to OTP verification
   - [ ] Session persists on return visit

---

## Security Verification

### Before Deploying
- [ ] All auth pages updated
- [ ] HTTPS enabled on production
- [ ] Cache expiry set appropriately (default: 30 days)
- [ ] Session validation implemented
- [ ] Invalid sessions clear automatically
- [ ] Users can clear cache from account settings
- [ ] Security audit completed (if required)

### For Each Page
- [ ] Email validation before caching
- [ ] Token validation on session restore
- [ ] User role/permission verification after auto-login
- [ ] Sensitive operations require re-authentication

---

## User Logout & Cache Clearing

### Add Logout Button
```html
<button id="logout-btn" type="button">Log Out</button>
```

### Add Logout Handler
```javascript
document.getElementById('logout-btn').addEventListener('click', async () => {
  const email = supabaseClient.auth.user()?.email;
  
  // Logout from Supabase and clear user's cache
  await window.AutoLogin.logoutAndClear(supabaseClient, email, false);
  
  // Redirect to login
  window.location.href = 'login.html';
});
```

### Add "Clear All Cache" Option (Account Settings)
```html
<button id="clear-cache-btn" type="button">Clear cached logins</button>
```

```javascript
document.getElementById('clear-cache-btn').addEventListener('click', () => {
  if (confirm('Clear all cached logins? You will need to verify with email codes.')) {
    window.userCache.clearAll();
    alert('All cached sessions cleared');
  }
});
```

---

## Monitoring & Metrics

### Track Implementation Progress
- **User Cache Created:** ✅ Dec 8, 2024
- **Tests Added & Passing:** ✅ 10/10 tests
- **Pages Updated:** 1/4 (guide-login.html)
- **Remaining Pages:** 3
  - `apps/mobile/partner-access.html`
  - `apps/web/user.html`
  - `apps/desktop/admin.html`

### Success Metrics (After Deployment)
- [ ] 50%+ users on cached login
- [ ] <1 second faster login for cached users
- [ ] Zero cache-related support tickets
- [ ] >90% cache hit rate
- [ ] <1% session validation failures

---

## Documentation

### Files Created/Updated
- ✅ `docs/USER-CACHE-IMPLEMENTATION.md` - Full documentation
- ✅ `docs/USER-CACHE-EXAMPLE.html` - Implementation example
- ✅ `frontend/shared/js/user-cache.js` - Core implementation
- ✅ `frontend/shared/js/auto-login.js` - Auto-login utilities
- ✅ `frontend/shared/js/user-cache.test.mjs` - Unit tests
- ✅ `frontend/shared/css/user-cache.css` - Styling
- ✅ `frontend/shared/js/email-otp-login.js` - Enhanced with auto-caching
- ✅ `apps/mobile/guide-login.html` - Integration example
- ✅ `frontend/mobile/features/auth/guide-login.js` - Integration example

---

## Troubleshooting Guide

### Issue: Email suggestions not showing
**Solution:**
1. Verify scripts loaded: Check Network tab in DevTools
2. Verify cache has emails: `window.userCache.getCachedEmails()` in console
3. Verify CSS loaded: Check if suggestion styles apply
4. Clear browser cache and reload

### Issue: Auto-login not working
**Solution:**
1. Check if session cached: `window.userCache.getSession('email@test.com')`
2. Verify Supabase client initialized: `console.log(supabaseClient)`
3. Check browser console for errors
4. Verify cache not expired: Age should be < 30 days

### Issue: Cache filling up
**Solution:**
1. Implement user cache clearing in account settings
2. Automatic cleanup removes expired sessions (30 days)
3. Each session ~500 bytes, localStorage usually 5-10MB limit
4. Add size monitoring if needed

---

## Quick Reference

### API Functions

**UserCache Class:**
```javascript
window.userCache.cacheSession(email, session, user)
window.userCache.getSession(email)
window.userCache.clearSession(email)
window.userCache.clearAll()
window.userCache.getCachedEmails()
```

**AutoLogin Module:**
```javascript
window.AutoLogin.attemptCachedAutoLogin(client, email)
window.AutoLogin.setupAutoLoginRedirect(client, url, email)
window.AutoLogin.quickLogin({client, email, onLoggedIn, onNeedsVerification})
window.AutoLogin.logoutAndClear(client, email, clearAll)
```

**UserCache UI:**
```javascript
window.UserCache.setupCachedEmailSuggestions(emailInput, container, onSelect)
```

---

## Sign Off

- **Implementation Date:** December 8, 2024
- **Created By:** Copilot
- **Status:** ✅ Core implementation complete, 1/4 pages updated
- **Next Steps:** Update remaining 3 login pages
- **Testing:** ✅ All unit tests passing

---

## Deployment Checklist

Before going live:
- [ ] All 4 login pages updated
- [ ] All tests passing
- [ ] No console errors
- [ ] Cache expiry time appropriate
- [ ] Logout/clear cache working
- [ ] User documentation updated
- [ ] Security review completed
- [ ] Performance testing passed
- [ ] Browser compatibility verified
- [ ] Rollback plan in place
