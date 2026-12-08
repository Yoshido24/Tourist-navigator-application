// User session caching to avoid re-verification on every login
// Stores session tokens and user data for auto-login capability

const USER_CACHE_KEY = 'montalban-user-cache';
const SESSION_CACHE_KEY = 'montalban-session-cache';
const CACHE_EXPIRY_DAYS = 30;

class UserCache {
  constructor() {
    this.cache = this.loadCache();
  }

  loadCache() {
    try {
      const cached = localStorage.getItem(USER_CACHE_KEY);
      return cached ? JSON.parse(cached) : {};
    } catch (error) {
      console.warn('Failed to load user cache:', error);
      return {};
    }
  }

  saveCache() {
    try {
      localStorage.setItem(USER_CACHE_KEY, JSON.stringify(this.cache));
    } catch (error) {
      console.error('Failed to save user cache:', error);
    }
  }

  /**
   * Cache a user session after successful verification
   * @param {string} email - User email address
   * @param {object} session - Supabase session object
   * @param {object} user - User profile data (optional)
   */
  cacheSession(email, session, user = null) {
    if (!email || !session?.access_token) {
      console.warn('Cannot cache invalid session');
      return;
    }

    this.cache[email.toLowerCase()] = {
      accessToken: session.access_token,
      refreshToken: session.refresh_token || null,
      expiresAt: session.expires_at || Date.now() + (24 * 60 * 60 * 1000),
      user: user || session.user || null,
      cachedAt: Date.now(),
      expiryDays: CACHE_EXPIRY_DAYS
    };

    this.saveCache();
  }

  /**
   * Retrieve cached session for email
   * @param {string} email - User email address
   * @returns {object|null} Cached session data or null if expired/missing
   */
  getSession(email) {
    const cached = this.cache[email.toLowerCase()];
    if (!cached) return null;

    // Check if cache has expired
    const ageInDays = (Date.now() - cached.cachedAt) / (1000 * 60 * 60 * 24);
    if (ageInDays > CACHE_EXPIRY_DAYS) {
      this.clearSession(email);
      return null;
    }

    return cached;
  }

  /**
   * Clear cached session for email
   * @param {string} email - User email address
   */
  clearSession(email) {
    delete this.cache[email.toLowerCase()];
    this.saveCache();
  }

  /**
   * Clear all cached sessions
   */
  clearAll() {
    this.cache = {};
    this.saveCache();
  }

  /**
   * Get all cached emails (for recent logins UI)
   * @returns {array} Array of cached email addresses
   */
  getCachedEmails() {
    return Object.keys(this.cache).filter(email => {
      const cached = this.cache[email];
      const ageInDays = (Date.now() - cached.cachedAt) / (1000 * 60 * 60 * 24);
      return ageInDays <= CACHE_EXPIRY_DAYS;
    });
  }

  /**
   * Restore session from cache for Supabase auth
   * @param {object} client - Supabase client
   * @param {string} email - User email
   * @returns {object|null} Supabase session or null
   */
  async restoreSession(client, email) {
    const cached = this.getSession(email);
    if (!cached) return null;

    try {
      // Attempt to set the session directly
      const { data, error } = await client.auth.setSession({
        access_token: cached.accessToken,
        refresh_token: cached.refreshToken
      });

      if (error) {
        // If session is invalid, clear it
        this.clearSession(email);
        return null;
      }

      return data.session;
    } catch (error) {
      console.error('Failed to restore session:', error);
      this.clearSession(email);
      return null;
    }
  }

  /**
   * Check if user has cached session and attempt auto-login
   * @param {object} client - Supabase client
   * @param {string} email - User email
   * @returns {object|null} Restored session or null
   */
  async attemptAutoLogin(client, email) {
    return this.restoreSession(client, email);
  }
}

// Global instance
window.userCache = new UserCache();

/**
 * Setup cached email suggestions on login form
 * @param {HTMLElement} emailInput - Email input field
 * @param {HTMLElement} suggestionsContainer - Container for email suggestions
 * @param {function} onEmailSelect - Callback when user selects an email
 */
function setupCachedEmailSuggestions(emailInput, suggestionsContainer, onEmailSelect) {
  if (!emailInput || !suggestionsContainer) return;

  const updateSuggestions = () => {
    const cachedEmails = window.userCache.getCachedEmails();
    const inputValue = emailInput.value.trim().toLowerCase();

    // Show suggestions if input is empty or matches cached emails
    const matches = cachedEmails.filter(email =>
      !inputValue || email.includes(inputValue)
    );

    if (matches.length === 0) {
      suggestionsContainer.hidden = true;
      return;
    }

    suggestionsContainer.innerHTML = matches.map(email => `
      <button type="button" class="cache-email-suggestion" data-email="${email}">
        <span class="suggestion-email">${email}</span>
        <span class="suggestion-label">Cached</span>
      </button>
    `).join('');

    suggestionsContainer.querySelectorAll('.cache-email-suggestion').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const email = btn.dataset.email;
        emailInput.value = email;
        suggestionsContainer.hidden = true;
        if (onEmailSelect) onEmailSelect(email);
      });
    });

    suggestionsContainer.hidden = false;
  };

  emailInput.addEventListener('focus', updateSuggestions);
  emailInput.addEventListener('input', updateSuggestions);
  document.addEventListener('click', (e) => {
    if (!e.target.closest('[data-cached-suggestions]') && !e.target.closest('input')) {
      suggestionsContainer.hidden = true;
    }
  });
}

window.UserCache = { setupCachedEmailSuggestions };
