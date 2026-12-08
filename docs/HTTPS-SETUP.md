# HTTPS Setup Guide for Tourist Navigator Application

## Overview

This guide explains how to enable HTTPS in your development and production environments. HTTPS is recommended when deploying user cache features or serving applications over untrusted networks.

## 🎯 Do You Need HTTPS?

| Scenario | Need HTTPS? | Why |
|----------|-------------|-----|
| **User cache on web** | ✅ **Yes** | Protects sensitive session tokens; browsers require HTTPS for secure storage APIs |
| **User cache on desktop** | ❌ No | Localhost is a secure context by default |
| **User cache on mobile apps** | ⚠️ **Optional** | Native Capacitor apps work with localhost; HTTPS for better security |
| **Production deployment** | ✅ **Yes** | Always use HTTPS in production |
| **Local development only** | ❌ No | Not required if testing locally without internet exposure |

## 1. Local Development (HTTP is fine)

For local testing, the application already works with HTTP:

### Desktop App
```bash
npm run desktop
```

### Web App (Local)
```bash
npm run dev  # Runs on http://localhost:3000
```

### Mobile App
Capacitor apps use localhost and don't require HTTPS locally.

---

## 2. Enable HTTPS Locally (Optional)

### Option A: Using mkcert (Recommended)

mkcert creates locally-trusted development certificates without browser warnings.

#### Installation

**Windows:**
```powershell
# Using Chocolatey
choco install mkcert

# Or download from: https://github.com/FiloSottile/mkcert/releases
```

**macOS:**
```bash
brew install mkcert
brew install nss  # Required for Firefox
```

**Linux:**
```bash
sudo apt-get install mkcert  # Debian/Ubuntu
# Or download from GitHub
```

#### Create Certificates

```bash
# Create a local CA (run once)
mkcert -install

# Generate certificate for localhost
mkcert localhost 127.0.0.1 ::1

# This creates:
# - localhost+2.pem (certificate)
# - localhost+2-key.pem (private key)
```

#### Use in Development

**Node.js (Express/Vite):**
```javascript
import fs from 'fs';
import https from 'https';
import app from './app.js';

const options = {
  key: fs.readFileSync('./localhost+2-key.pem'),
  cert: fs.readFileSync('./localhost+2.pem')
};

https.createServer(options, app).listen(3000);
console.log('HTTPS running on https://localhost:3000');
```

**Vite Configuration:**
```javascript
// vite.config.js
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';

export default defineConfig({
  plugins: [react()],
  server: {
    https: {
      key: fs.readFileSync('./localhost+2-key.pem'),
      cert: fs.readFileSync('./localhost+2.pem')
    },
    port: 3000
  }
});
```

**Electron/Desktop App:**
Modify your dev server startup:
```javascript
const devServer = `https://localhost:3000`;
mainWindow.loadURL(devServer);
```

### Option B: Self-Signed Certificates

Create self-signed certificates with OpenSSL:

```bash
# Generate private key and certificate
openssl req -x509 -newkey rsa:4096 -keyout key.pem -out cert.pem -days 365 -nodes

# When prompted, enter:
# Common Name (CN): localhost
# Leave other fields empty or fill as needed
```

**Note:** Browsers will show a warning. Recommended only for testing.

---

## 3. Production Deployment

### Web App (Netlify/Vercel)

Netlify and Vercel **automatically enable HTTPS** for all deployments.

**No additional configuration needed** — just deploy:

```bash
netlify deploy
# or
vercel deploy
```

### Custom Server (Node.js)

#### Using Let's Encrypt (Free & Automatic)

```bash
# Install Certbot
npm install -g certbot

# Generate certificate
sudo certbot certonly --standalone -d yourdomain.com

# Certificates stored in: /etc/letsencrypt/live/yourdomain.com/
```

**Node.js Server:**
```javascript
import fs from 'fs';
import https from 'https';
import app from './app.js';

const options = {
  key: fs.readFileSync('/etc/letsencrypt/live/yourdomain.com/privkey.pem'),
  cert: fs.readFileSync('/etc/letsencrypt/live/yourdomain.com/fullchain.pem')
};

https.createServer(options, app).listen(443, () => {
  console.log('Secure server running on https://yourdomain.com');
});
```

#### Using Cloudflare (Easiest)

1. Point your domain to Cloudflare (free plan available)
2. Enable "Full (Strict)" SSL/TLS mode
3. Cloudflare handles HTTPS automatically

#### Using nginx Reverse Proxy

```nginx
server {
    listen 443 ssl http2;
    server_name yourdomain.com;

    ssl_certificate /etc/letsencrypt/live/yourdomain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/yourdomain.com/privkey.pem;

    location / {
        proxy_pass http://localhost:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

### Docker Deployment

```dockerfile
FROM node:18-alpine

WORKDIR /app

# Copy certificates
COPY /etc/letsencrypt /etc/letsencrypt
COPY package.json .
RUN npm install

COPY . .

EXPOSE 443
CMD ["node", "server.js"]
```

### Mobile Apps (Capacitor)

For native mobile deployments, the backend API must use HTTPS:

```json
// capacitor.config.json
{
  "appId": "com.example.app",
  "appName": "Tourist Navigator",
  "server": {
    "url": "https://api.yourdomain.com",
    "cleartext": false
  }
}
```

---

## 4. Security Checklist

- [ ] Use HTTPS in production
- [ ] Certificate is valid and not self-signed
- [ ] Set `Strict-Transport-Security` header:
  ```javascript
  app.use((req, res, next) => {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    next();
  });
  ```
- [ ] Redirect HTTP → HTTPS:
  ```javascript
  app.use((req, res, next) => {
    if (req.header('x-forwarded-proto') !== 'https') {
      res.redirect(`https://${req.header('host')}${req.url}`);
    }
    next();
  });
  ```
- [ ] Enable CORS only for trusted origins
- [ ] Keep certificates updated (Let's Encrypt auto-renews)

---

## 5. User Cache & HTTPS

If you're using the user cache feature for session persistence:

### Why HTTPS Matters for Caching

1. **IndexedDB Security**: Modern browsers restrict IndexedDB access to secure contexts (HTTPS)
2. **LocalStorage Protection**: Session tokens in storage need encryption in transit
3. **API Calls**: Cached credentials should only be sent over HTTPS

### Enable Caching Over HTTPS

```javascript
// frontend/shared/js/state.js
// Cache already checks for secure context:
if (window.isSecureContext) {
  // Use IndexedDB for persistent cache
} else {
  // Fall back to session storage (cleared on close)
}
```

### Configuration

The cache is automatically configured for HTTPS. No additional setup needed.

---

## Troubleshooting

### "Invalid certificate" error

**Solution**: Use mkcert for local development or add certificate to trust store.

### "Mixed Content" warning

**Solution**: Ensure all resources (scripts, images, API calls) use HTTPS.

### "CORS error" with HTTPS

**Solution**: Configure CORS headers in backend:
```javascript
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', 'https://yourdomain.com');
  res.header('Access-Control-Allow-Credentials', 'true');
  next();
});
```

### Certificate expired

**Solution (Let's Encrypt):**
```bash
sudo certbot renew
```

Certbot auto-renews 30 days before expiration.

---

## Quick Reference

| Task | Command |
|------|---------|
| Generate mkcert | `mkcert localhost 127.0.0.1` |
| Generate self-signed | `openssl req -x509 -newkey rsa:4096 -keyout key.pem -out cert.pem -days 365 -nodes` |
| Get Let's Encrypt cert | `sudo certbot certonly --standalone -d yourdomain.com` |
| Renew Let's Encrypt | `sudo certbot renew` |
| Test HTTPS server | `curl -k https://localhost:3000` |

---

## Next Steps

1. For **production**: Use Netlify (auto HTTPS) or Let's Encrypt
2. For **development**: mkcert is recommended for local testing
3. For **user cache**: Deploy with HTTPS to enable full caching features

Questions? See the main [README.md](../README.md) or check deployment docs in `docs/`.
