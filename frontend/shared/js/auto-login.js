// Auto-login utility to restore cached sessions on app startup
// Checks for valid cached sessions and logs users in without OTP verification

/**
 * Attempt to auto-login with cached session
 * @param {object} client - Supabase auth client
 * @param {string} email - Optional email to restore; if null, tries last used
 * @returns {object|null} Restored session or null
 */
async function attemptCachedAutoLogin(client, email = null) {
  if (!window.userCache) return null;

  try {
    // If no email specified, try to get last cached session
    if (!email) {
      const cachedEmails = window.userCache.getCachedEmails();
      if (cachedEmails.length === 0) return null;
      email = cachedEmails[0]; // Get most recent
    }

    // Attempt to restore from cache
    const session = await window.userCache.attemptAutoLogin(client, email);
    if (session) {
      console.log('Successfully restored cached session for:', email);
      return session;
    }
  } catch (error) {
    console.error('Auto-login failed:', error);
  }

  return null;
}

/**
 * Setup auto-login check when page loads
 * Redirect to dashboard if user has valid cached session
 * @param {object} client - Supabase auth client
 * @param {string} dashboardUrl - URL to redirect to on successful auto-login
 * @param {string|null} email - Optional email to restore
 */
async function setupAutoLoginRedirect(client, dashboardUrl, email = null) {
  if (!window.userCache || !dashboardUrl) return;

  try {
    const session = await attemptCachedAutoLogin(client, email);
    if (session) {
      // Redirect to dashboard if login successful
      window.location.href = dashboardUrl;
    }
  } catch (error) {
    console.error('Auto-login redirect setup failed:', error);
  }
}

/**
 * Quick login helper - tries cache first, then falls back to OTP
 * @param {object} options - Configuration options
 * @param {object} options.client - Supabase client
 * @param {string} options.email - User email
 * @param {function} options.onLoggedIn - Callback on successful login
 * @param {function} options.onNeedsVerification - Callback if OTP needed
 * @returns {object|null} Session if cached login succeeded, null if OTP needed
 */
async function quickLogin({
  client,
  email,
  onLoggedIn,
  onNeedsVerification
}) {
  if (!email || !window.userCache) {
    return null;
  }

  try {
    // Try cached session first
    const session = await window.userCache.attemptAutoLogin(client, email);
    if (session) {
      if (onLoggedIn) onLoggedIn(session);
      return session;
    }

    // No cache, need OTP verification
    if (onNeedsVerification) onNeedsVerification();
  } catch (error) {
    console.error('Quick login failed:', error);
    if (onNeedsVerification) onNeedsVerification();
  }

  return null;
}

/**
 * Logout and clear cache
 * @param {object} client - Supabase auth client
 * @param {string} email - Optional email to clear; if null, clears all
 * @param {boolean} clearAll - If true, clear all cached sessions
 */
async function logoutAndClear(client, email = null, clearAll = false) {
  try {
    // Sign out from Supabase
    await client.auth.signOut();
  } catch (error) {
    console.error('Supabase sign out failed:', error);
  }

  // Clear cache
  if (window.userCache) {
    if (clearAll) {
      window.userCache.clearAll();
    } else if (email) {
      window.userCache.clearSession(email);
    }
  }
}

window.AutoLogin = {
  attemptCachedAutoLogin,
  setupAutoLoginRedirect,
  quickLogin,
  logoutAndClear
};
