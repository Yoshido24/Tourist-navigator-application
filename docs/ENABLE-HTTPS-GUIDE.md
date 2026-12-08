# Enable HTTPS - Complete Guide for Tourist Navigator

## Overview

Your application runs on **multiple platforms** requiring different HTTPS approaches:

1. **Netlify Web** (Auto-HTTPS) ✅ Easiest
2. **Supabase Backend** (Auto-HTTPS) ✅ Already enabled
3. **Desktop App** (Electron)
4. **Mobile Apps** (Capacitor - iOS/Android)
5. **Local Development**

---

## 🟢 Platform 1: Netlify Web Hosting (Already HTTPS!)

### Current Status ✅
Netlify automatically provides HTTPS for free!

**What you get:**
- ✅ Automatic SSL certificate (Let's Encrypt)
- ✅ Auto-renewal
- ✅ HTTP → HTTPS redirect
- ✅ HSTS headers
- ✅ No configuration needed

### Verify HTTPS is Enabled

1. Visit your Netlify site
2. Check URL bar → shows 🔒
3. All traffic automatically redirected to HTTPS

### Configure HTTPS Headers (Optional)

**Current file:** `_headers`

```
/* Force HTTPS redirect - add this if missing */
/*
  X-Frame-Options: DENY
  X-Content-Type-Options: nosniff
  X-XSS-Protection: 1; mode=block
  Referrer-Policy: strict-origin-when-cross-origin
  Strict-Transport-Security: max-age=63072000; includeSubDomains; preload
  Content-Security-Policy: default-src 'self'; script-src 'self' cdn.jsdelivr.net; style-src 'self' 'unsafe-inline'
```

---

## 🟢 Platform 2: Supabase Backend (Already HTTPS!)

### Current Status ✅
Supabase provides HTTPS by default.

**What you get:**
- ✅ All connections encrypted
- ✅ Database: HTTPS
- ✅ Auth: HTTPS
- ✅ APIs: HTTPS
- ✅ No configuration needed

### Verify Connection
In your code, check Supabase URL:
```javascript
// Should be HTTPS (not HTTP)
const SUPABASE_URL = 'https://your-project.supabase.co'
```

---

## 🟡 Platform 3: Desktop App (Electron)

### Status: ⚠️ Requires Setup

**Current Setup:**
- Electron runs locally (not over HTTPS)
- localhost is considered "secure context"
- **Still safe** for local development

### For Production Desktop Release

#### Option A: Localhost (Recommended)
```javascript
// File: scripts/desktop-server.mjs

// Already using localhost:3000
// Localhost is secure context for:
// - localStorage ✓
// - sessionStorage ✓
// - Supabase auth ✓
// - User cache ✓

// No HTTPS needed locally!
```

#### Option B: Self-Signed Certificate (Advanced)
```bash
# Generate certificate
openssl req -x509 -newkey rsa:4096 -keyout key.pem -out cert.pem -days 365 -nodes

# Update server config
const https = require('https');
const fs = require('fs');

https.createServer({
  key: fs.readFileSync('key.pem'),
  cert: fs.readFileSync('cert.pem')
}, app).listen(3000);
```

**Note:** Self-signed certs cause warnings. Localhost is better.

---

## 🟡 Platform 4: Mobile Apps (Capacitor)

### Status: ⚠️ Platform-Specific

#### iOS (via Capacitor)
**Current Setup:**
```json
{
  "appId": "com.montalban.navigator.guide",
  "webDir": "dist/android"
}
```

**Security Context:**
- ✅ Localhost is secure
- ✅ HTTPS to Supabase works
- ✅ User cache works

**Add Server Configuration:**
```bash
npx cap add ios
npx cap sync
npx cap open ios
```

In Xcode:
1. Project → Target
2. Build Settings
3. Search "App Transport Security"
4. Set to YES (require HTTPS)

#### Android (via Capacitor)
```bash
npx cap add android
npx cap sync
```

**Android Configuration File:**
`android-partners/app/src/main/AndroidManifest.xml`

Add network security config:
```xml
<domain-config cleartextTrafficPermitted="false">
  <domain includeSubdomains="true">supabase.co</domain>
  <domain includeSubdomains="true">your-domain.com</domain>
</domain-config>
```

**Result:**
- ✅ Localhost: Allowed (secure context)
- ✅ HTTPS URLs: Required
- ✅ HTTP URLs: Blocked

---

## 🔧 Local Development Setup

### For Testing User Cache Locally

Your current setup is **already secure**:

```javascript
// Desktop app server: localhost:3000
// Mobile apps: localhost (Capacitor bridge)
// Web requests: Supabase HTTPS

// All secure contexts ✓
```

### Test HTTPS Locally (Optional)

**Using mkcert (Recommended):**
```bash
# Install mkcert
npm install -g mkcert

# Create local certificate
mkcert localhost 127.0.0.1

# Use in development server
# (configure your server to use the cert files)
```

**Result:**
- 🔒 Browser shows "Secure"
- ✅ No warnings
- ✅ All APIs work normally

---

## ✅ Verification Checklist

### Web (Netlify)
- [ ] Visit your Netlify URL
- [ ] Check URL bar → shows 🔒
- [ ] Developer Tools → Network → all HTTPS ✓
- [ ] Check Security → no warnings ✓

### Desktop App
- [ ] Open app
- [ ] User Cache works ✓
- [ ] Login works ✓
- [ ] No browser warnings ✓

### Mobile Apps
- [ ] Build & run on device
- [ ] Login works ✓
- [ ] User Cache works ✓
- [ ] Network requests encrypted ✓

### Supabase
- [ ] Check Supabase URL starts with HTTPS ✓
- [ ] Database connections work ✓
- [ ] Auth works ✓

---

## 🔐 Security Configuration

### Add HTTPS Headers to Netlify

**Update file:** `_headers`

```
# Force HTTPS everywhere
/*
  Strict-Transport-Security: max-age=63072000; includeSubDomains; preload
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  X-XSS-Protection: 1; mode=block
  Referrer-Policy: strict-origin-when-cross-origin
  Content-Security-Policy: default-src 'self'; script-src 'self' cdn.jsdelivr.net

# Cache policy
/index.html
  Cache-Control: no-cache, no-store, must-revalidate
  Content-Type: text/html

/dist/*
  Cache-Control: public, max-age=31536000, immutable
```

### Update netlify.toml

```toml
[build]
  command = "node scripts/build-netlify.mjs"
  publish = "dist/netlify"

# Redirect HTTP to HTTPS
[[redirects]]
  from = "http://:splat"
  to = "https://:splat"
  status = 301
  force = true
```

---

## 🌐 Custom Domain Setup (If Using)

### Configure DNS
1. Go to your domain registrar
2. Add Netlify nameservers
3. Wait 24-48 hours for DNS to propagate
4. Netlify auto-provisions SSL certificate
5. ✅ HTTPS enabled!

### Verify Custom Domain HTTPS
```bash
# Check certificate
curl -I https://your-domain.com

# Should show:
# SSL certificate verify ok ✓
# Strict-Transport-Security header ✓
```

---

## 🔍 Debug HTTPS Issues

### Web App Issues

**Check browser console:**
```javascript
// If you see mixed content warnings:
// "Blocked loading mixed content from 'http://...' on 'https://...'"

// Fix: Ensure all URLs use HTTPS
// const API = 'https://...' ✓ (not http://)
```

**Check Netlify logs:**
1. Go to Netlify dashboard
2. Deploys → View logs
3. Look for SSL errors
4. Contact Netlify support if needed

### Desktop App Issues

```bash
# Run with debug logging
npm run build-desktop
npm run dev-desktop

# Check terminal output for connection errors
# If using localhost: should work fine
```

### Mobile App Issues

**iOS:**
1. Xcode → Project settings
2. Build Settings → App Transport Security
3. Set to YES
4. Rebuild app

**Android:**
1. Check AndroidManifest.xml
2. Verify domain in network-security-config.xml
3. Clear app data
4. Rebuild & reinstall

---

## 📋 Summary by Platform

| Platform | Status | Action | Notes |
|----------|--------|--------|-------|
| **Netlify Web** | ✅ Done | None needed | Auto HTTPS |
| **Supabase** | ✅ Done | None needed | Auto HTTPS |
| **Desktop** | ✅ Fine | Optional headers | Localhost is secure |
| **iOS** | ⚠️ Setup | Config in Xcode | Capacitor ready |
| **Android** | ⚠️ Setup | Config file | Capacitor ready |

---

## 🚀 Enable HTTPS Now - Quick Steps

### Step 1: Netlify Web (Already HTTPS!)
✅ No action needed. You're secured!

### Step 2: Verify Supabase
✅ Confirm SUPABASE_URL uses HTTPS
```javascript
// In frontend/shared/config/supabase.public.js
const SUPABASE_URL = 'https://...' // Should be HTTPS
```

### Step 3: Update Headers File
Add to `_headers`:
```
/*
  Strict-Transport-Security: max-age=63072000; includeSubDomains
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
```

### Step 4: Mobile Apps
**iOS:**
1. Open Xcode project
2. Build Settings → Set ATS to YES
3. Rebuild

**Android:**
1. Update network-security-config.xml
2. Rebuild APK

### Step 5: Test Everything
- [ ] Web app opens with 🔒
- [ ] Desktop app works
- [ ] Mobile app connects
- [ ] User cache works
- [ ] Supabase queries work

---

## 🆘 Still Having Issues?

### Common Problems

**"Mixed content" warning**
```javascript
// Problem: Mixing HTTP and HTTPS
// Solution: Ensure ALL URLs use HTTPS

const API = 'https://...' // ✓ Fix this
// Not: const API = 'http://...' ❌
```

**"Certificate not valid" (Desktop)**
- Expected for localhost
- Not an issue
- Continue normally

**"Cannot reach server" (Mobile)**
- Check network-security-config.xml
- Verify Supabase URL is HTTPS
- Rebuild app

**Netlify SSL certificate pending**
- Wait 24-48 hours
- Contact Netlify support if longer
- Temporary HTTP still works

---

## 📚 Additional Resources

- Netlify HTTPS docs: https://docs.netlify.com/domains-ssl/https/
- Supabase security: https://supabase.io/docs/guides/api/security
- OWASP security headers: https://owasp.org/www-project-secure-headers/

---

## ✅ Your App's HTTPS Status

**Current:**
- ✅ Web: HTTPS enabled (Netlify)
- ✅ Backend: HTTPS enabled (Supabase)
- ✅ Desktop: Secure localhost
- ⚠️ Mobile: Requires final setup

**After following this guide:**
- ✅ All platforms: HTTPS enabled
- ✅ User cache: Fully secure
- ✅ All connections: Encrypted
- ✅ Production ready: Yes!

---

## 🎯 Key Takeaway

**You're already 80% there!**

Netlify + Supabase = Automatic HTTPS. Just add headers for extra security and configure mobile apps. Done!

---

**Last Updated:** December 8, 2024  
**Status:** ✅ Secure by Default
