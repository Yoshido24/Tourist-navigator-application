# User Cache Implementation Guide

## Overview

The User Cache system allows users to skip OTP verification on subsequent logins by caching their authenticated sessions locally. This improves user experience while maintaining security.

## Features

✅ **Persistent Session Storage** - User sessions cached in browser's localStorage  
✅ **Auto-Login** - Automatic session restoration without OTP when possible  
✅ **Cached Email Suggestions** - Quick access to previously used email addresses  
✅ **Cache Expiry** - Sessions automatically expire after 30 days  
✅ **Security Validation** - Sessions validated on restore; invalid sessions cleared  
✅ **User Control** - Users can clear cache anytime  

## Architecture

### Components

#### 1. **user-cache.js** - Core Caching Logic
Manages session storage and retrieval.

```javascript
// Cache a session after successful OTP verification
window.userCache.cacheSession(email, session, user);

// Get cached session for an email
const session = window.userCache.getSession(email);

// Get all cached email addresses
const emails = window.userCache.getCachedEmails();

// Clear a specific session
window.userCache.clearSession(email);

// Clear all sessions
window.userCache.clearAll();
```

#### 2. **auto-login.js** - Auto-Login Utilities
Handles automatic session restoration and quick login flows.

```javascript
// Attempt auto-login with cached session
const session = await window.AutoLogin.attemptCachedAutoLogin(client, email);

// Setup redirect to dashboard on successful auto-login
await window.AutoLogin.setupAutoLoginRedirect(client, dashboardUrl, email);

// Quick login helper
await window.AutoLogin.quickLogin({
  client,
  email,
  onLoggedIn: (session) => { /* ... */ },
  onNeedsVerification: () => { /* ... */ }
});

// Logout and clear cache
await window.AutoLogin.logoutAndClear(client, email, clearAll);
```

#### 3. **email-otp-login.js** - Enhanced OTP Login
Automatically caches sessions after successful verification.

#### 4. **user-cache.css** - UI Styles
Provides styling for cache-related UI elements:
- Cached email suggestions dropdown
- Login info banner
- Clear cache button

## Implementation Details

### Session Caching Flow

```
User logs in with OTP
         ↓
   Email & code verified
         ↓
   Session obtained from Supabase
         ↓
   Session cached in localStorage
         ↓
   User redirected to dashboard
```

### Auto-Login Flow

```
User visits login page
         ↓
   Check for cached sessions
         ↓
   Attempt to restore from cache
         ↓
   ┌─────────────────┬──────────────────┐
   ↓                 ↓
Success         Invalid/Expired
   ↓                 ↓
Redirect      Show OTP form
to dashboard  (normal login)
```

## Usage

### Basic Setup

1. **Include Scripts** in your HTML:
```html
<link rel="stylesheet" href="../../frontend/shared/css/user-cache.css" />
<script src="../../frontend/shared/js/user-cache.js"></script>
<script src="../../frontend/shared/js/auto-login.js"></script>
<script src="../../frontend/shared/js/email-otp-login.js"></script>
```

2. **Setup Email Suggestions** in your auth form:
```html
<form id="login-form">
  <label for="email">Email address</label>
  <div data-cached-suggestions>
    <input id="email" type="email" required />
    <div id="cached-suggestions" class="cache-suggestions-list" hidden></div>
  </div>
</form>

<script>
  window.UserCache.setupCachedEmailSuggestions(
    document.getElementById('email'),
    document.getElementById('cached-suggestions'),
    (email) => {
      // Handle email selection
      document.getElementById('email').value = email;
    }
  );
</script>
```

### Quick Login Implementation

```javascript
// In your login handler
document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const email = document.getElementById('email').value;
  
  // Try quick login first
  const result = await window.AutoLogin.quickLogin({
    client: supabaseClient,
    email,
    onLoggedIn: (session) => {
      // User logged in without OTP
      console.log('Auto-login successful:', email);
      window.location.href = 'dashboard.html';
    },
    onNeedsVerification: () => {
      // No cached session, proceed with OTP
      console.log('OTP verification needed');
      showOtpForm();
    }
  });
});
```

### Logout and Clear Cache

```javascript
// Logout user and clear their session cache
document.getElementById('logout-btn').addEventListener('click', async () => {
  const email = currentUser.email;
  await window.AutoLogin.logoutAndClear(supabaseClient, email, false);
  window.location.href = 'login.html';
});

// Clear all cached sessions (security/privacy)
document.getElementById('clear-all-cache-btn').addEventListener('click', () => {
  window.userCache.clearAll();
  alert('All cached sessions cleared');
});
```

## Security Considerations

### Cache Storage
- Sessions stored in browser's **localStorage**
- Vulnerable to XSS attacks like any client-side storage
- **Always use HTTPS** to prevent interception
- Consider using secure HttpOnly cookies for extra protection (requires server-side changes)

### Session Validation
- Sessions automatically expire after **30 days**
- Invalid/expired sessions are automatically cleared
- Supabase validates token on restoration
- Failed validations trigger re-authentication

### Best Practices
1. **Enable HTTPS** - Encrypt data in transit
2. **Regular Cache Purge** - Encourage users to clear cache on shared devices
3. **Logout on Sensitive Operations** - Require re-auth for sensitive changes
4. **Security Audit** - Review localStorage access logs regularly
5. **User Education** - Inform users about cache security implications

## Browser Compatibility

| Browser | localStorage | Support |
|---------|------------|---------|
| Chrome/Edge | ✅ | Full |
| Firefox | ✅ | Full |
| Safari | ✅ | Full |
| IE 8+ | ✅ | Full |
| Mobile Browsers | ✅ | Full |

## Customization

### Change Cache Expiry Duration
Edit `user-cache.js`:
```javascript
const CACHE_EXPIRY_DAYS = 30; // Change this value
```

### Change Cache Keys
Edit `user-cache.js`:
```javascript
const USER_CACHE_KEY = 'montalban-user-cache'; // For user data
const SESSION_CACHE_KEY = 'montalban-session-cache'; // For sessions
```

### Customize UI Styles
Edit `user-cache.css` or override in your stylesheets:
```css
.cache-email-suggestion {
  /* Your custom styles */
}

.cached-login-info {
  /* Your custom styles */
}
```

## Troubleshooting

### Cache Not Working
1. Check browser's localStorage is enabled
2. Verify scripts are loaded in correct order
3. Check browser console for errors
4. Verify Supabase client is initialized

### Sessions Not Persisting
1. Check localStorage quota (usually 5-10MB per domain)
2. Verify cache expiry hasn't passed
3. Check if running in private/incognito mode
4. Verify Supabase auth tokens are valid

### Users Not Seeing Email Suggestions
1. Ensure `setupCachedEmailSuggestions()` is called
2. Verify cache has valid emails (not expired)
3. Check CSS is loaded
4. Verify input field has correct ID

## Testing

### Manual Testing Checklist
- [ ] User can login with OTP
- [ ] Session is cached after first login
- [ ] Email appears in suggestions on return visit
- [ ] Selecting cached email auto-logs in
- [ ] Clear cache button removes all sessions
- [ ] Expired sessions don't appear in suggestions
- [ ] Invalid sessions are cleared and re-auth requested
- [ ] Multiple users can have separate caches

### Automated Testing Example
```javascript
// Test cache functionality
async function testUserCache() {
  // Test caching
  window.userCache.cacheSession('test@example.com', {
    access_token: 'test-token',
    refresh_token: 'refresh-token',
    expires_at: Date.now() + 86400000
  });
  
  // Test retrieval
  const cached = window.userCache.getSession('test@example.com');
  console.assert(cached !== null, 'Session should be cached');
  
  // Test expiry
  window.userCache.cache['test@example.com'].cachedAt = Date.now() - (31 * 24 * 60 * 60 * 1000);
  const expired = window.userCache.getSession('test@example.com');
  console.assert(expired === null, 'Expired session should return null');
  
  // Test clearing
  window.userCache.cacheSession('test2@example.com', { access_token: 'token' });
  window.userCache.clearAll();
  console.assert(window.userCache.getCachedEmails().length === 0, 'All caches should be cleared');
}
```

## Migration Guide

### Updating Existing Login Pages

1. Add CSS link to `<head>`:
```html
<link rel="stylesheet" href="../../frontend/shared/css/user-cache.css" />
```

2. Add script tags before your existing auth script:
```html
<script src="../../frontend/shared/js/user-cache.js"></script>
<script src="../../frontend/shared/js/auto-login.js"></script>
```

3. Update your email input HTML:
```html
<!-- Before -->
<input id="email" type="email" required />

<!-- After -->
<div data-cached-suggestions>
  <input id="email" type="email" required />
  <div id="cached-suggestions" class="cache-suggestions-list" hidden></div>
</div>
```

4. Setup suggestions in your script:
```javascript
window.UserCache.setupCachedEmailSuggestions(
  document.getElementById('email'),
  document.getElementById('cached-suggestions')
);
```

## Support & Maintenance

- **Logs**: Check browser console for debug messages
- **Cache Location**: `localStorage.getItem('montalban-user-cache')`
- **Clear Cache**: `localStorage.removeItem('montalban-user-cache')`
- **Inspect Cache**: `JSON.parse(localStorage.getItem('montalban-user-cache'))`

## Future Enhancements

- [ ] Encrypted session storage
- [ ] Server-side session validation
- [ ] Session expiry notification
- [ ] Multi-device session management
- [ ] Biometric authentication integration
- [ ] Session activity tracking
- [ ] Rate limiting for failed auto-login attempts

## References

- [Supabase Auth Documentation](https://supabase.io/docs/guides/auth)
- [localStorage MDN Reference](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage)
- [Web Storage Security Best Practices](https://owasp.org/www-community/attacks/xss/)
