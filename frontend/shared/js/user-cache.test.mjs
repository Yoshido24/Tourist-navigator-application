// User cache unit tests
// Run with: node user-cache.test.mjs

import assert from 'assert';

// Mock localStorage for testing
class MockLocalStorage {
  constructor() {
    this.store = {};
  }
  
  getItem(key) {
    return this.store[key] || null;
  }
  
  setItem(key, value) {
    this.store[key] = String(value);
  }
  
  removeItem(key) {
    delete this.store[key];
  }
  
  clear() {
    this.store = {};
  }
}

// Mock window object
global.localStorage = new MockLocalStorage();

// UserCache implementation for testing
class UserCache {
  constructor() {
    this.cache = this.loadCache();
  }

  loadCache() {
    try {
      const cached = global.localStorage.getItem('montalban-user-cache');
      return cached ? JSON.parse(cached) : {};
    } catch (error) {
      return {};
    }
  }

  saveCache() {
    try {
      global.localStorage.setItem('montalban-user-cache', JSON.stringify(this.cache));
    } catch (error) {}
  }

  cacheSession(email, session, user = null) {
    if (!email || !session?.access_token) return;
    
    this.cache[email.toLowerCase()] = {
      accessToken: session.access_token,
      refreshToken: session.refresh_token || null,
      expiresAt: session.expires_at || Date.now() + (24 * 60 * 60 * 1000),
      user: user || session.user || null,
      cachedAt: Date.now(),
      expiryDays: 30
    };
    
    this.saveCache();
  }

  getSession(email) {
    const cached = this.cache[email.toLowerCase()];
    if (!cached) return null;

    const ageInDays = (Date.now() - cached.cachedAt) / (1000 * 60 * 60 * 24);
    if (ageInDays > 30) {
      this.clearSession(email);
      return null;
    }

    return cached;
  }

  clearSession(email) {
    delete this.cache[email.toLowerCase()];
    this.saveCache();
  }

  clearAll() {
    this.cache = {};
    this.saveCache();
  }

  getCachedEmails() {
    return Object.keys(this.cache).filter(email => {
      const cached = this.cache[email];
      const ageInDays = (Date.now() - cached.cachedAt) / (1000 * 60 * 60 * 24);
      return ageInDays <= 30;
    });
  }

  async restoreSession(client, email) {
    const cached = this.getSession(email);
    if (!cached) return null;

    try {
      return { 
        access_token: cached.accessToken,
        refresh_token: cached.refreshToken
      };
    } catch (error) {
      this.clearSession(email);
      return null;
    }
  }
}

// Test suite
console.log('Running User Cache Tests...\n');

// Test 1: Cache session
console.log('✓ Test 1: Cache session');
const cache = new UserCache();
cache.cacheSession('user@example.com', {
  access_token: 'test-token-123',
  refresh_token: 'refresh-token-456'
});
assert(cache.getSession('user@example.com') !== null, 'Session should be cached');
assert(cache.getSession('user@example.com').accessToken === 'test-token-123', 'Token should match');

// Test 2: Case-insensitive email lookup
console.log('✓ Test 2: Case-insensitive email lookup');
const session = cache.getSession('USER@EXAMPLE.COM');
assert(session !== null, 'Email lookup should be case-insensitive');
assert(session.accessToken === 'test-token-123', 'Should retrieve same session');

// Test 3: Get cached emails
console.log('✓ Test 3: Get cached emails');
cache.cacheSession('another@example.com', { access_token: 'token-999' });
const emails = cache.getCachedEmails();
assert(emails.length === 2, 'Should have 2 cached emails');
assert(emails.includes('user@example.com'), 'Should include first email');
assert(emails.includes('another@example.com'), 'Should include second email');

// Test 4: Clear single session
console.log('✓ Test 4: Clear single session');
cache.clearSession('user@example.com');
assert(cache.getSession('user@example.com') === null, 'Session should be cleared');
assert(cache.getCachedEmails().length === 1, 'Should have 1 cached email left');

// Test 5: Clear all sessions
console.log('✓ Test 5: Clear all sessions');
cache.clearAll();
assert(cache.getCachedEmails().length === 0, 'Should have no cached emails');

// Test 6: Session expiry
console.log('✓ Test 6: Session expiry');
cache.cacheSession('expire@example.com', { access_token: 'token-exp' });
cache.cache['expire@example.com'].cachedAt = Date.now() - (31 * 24 * 60 * 60 * 1000); // 31 days ago
assert(cache.getSession('expire@example.com') === null, 'Expired session should return null');
assert(cache.getCachedEmails().length === 0, 'Expired session should not appear in list');

// Test 7: Persistence through localStorage
console.log('✓ Test 7: Persistence through localStorage');
global.localStorage.clear();
const cache2 = new UserCache();
cache2.cacheSession('persist@example.com', { access_token: 'persist-token' });
const cache3 = new UserCache(); // New instance should load from localStorage
assert(cache3.getSession('persist@example.com') !== null, 'Session should persist in localStorage');

// Test 8: Invalid session handling
console.log('✓ Test 8: Invalid session handling');
global.localStorage.clear();
const cache4 = new UserCache();
cache4.cacheSession('invalid@example.com', {}); // No access_token
assert(cache4.getSession('invalid@example.com') === null, 'Invalid session should not be cached');

// Test 9: User data storage
console.log('✓ Test 9: User data storage');
global.localStorage.clear();
const cache5 = new UserCache();
const userData = { id: 'user-123', email: 'user@example.com', name: 'Test User' };
cache5.cacheSession('user@example.com', 
  { access_token: 'token-123' }, 
  userData
);
const cached = cache5.getSession('user@example.com');
assert(cached.user.id === 'user-123', 'User data should be cached');
assert(cached.user.name === 'Test User', 'User name should be preserved');

// Test 10: Multiple users independent
console.log('✓ Test 10: Multiple users independent');
global.localStorage.clear();
const cache6 = new UserCache();
cache6.cacheSession('user1@example.com', { access_token: 'token1' });
cache6.cacheSession('user2@example.com', { access_token: 'token2' });
cache6.clearSession('user1@example.com');
assert(cache6.getSession('user1@example.com') === null, 'User1 session should be cleared');
assert(cache6.getSession('user2@example.com') !== null, 'User2 session should remain');

console.log('\n✅ All tests passed!');

