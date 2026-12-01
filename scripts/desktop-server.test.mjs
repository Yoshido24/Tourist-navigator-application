import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { startDesktopServer } from './desktop-server.mjs';

test('desktop package includes admin pages but not tourist or partner portals', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'navigator-desktop-build-'));
  try {
    execFileSync(process.execPath, ['scripts/build-desktop.mjs', root]);
    for (const file of ['apps/desktop/admin-access.html', 'apps/desktop/admin.html', 'apps/desktop/barangay-admin.html']) {
      assert.equal(existsSync(path.join(root, file)), true, `${file} should be bundled`);
    }
    for (const file of ['apps/web/index.html', 'apps/mobile/partner-access.html', 'apps/desktop/resort-manager.html']) {
      assert.equal(existsSync(path.join(root, file)), false, `${file} should not be bundled`);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('serves app files on localhost without exposing files outside the app', async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'navigator-desktop-'));
  writeFileSync(path.join(root, 'index.html'), '<h1>Admin</h1>');
  writeFileSync(path.join(root, '_headers'), "  Content-Security-Policy: default-src 'self'\n");
  const server = await startDesktopServer(root, 0);
  try {
    const port = server.address().port;
    const page = await fetch(`http://127.0.0.1:${port}/index.html`);
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-type'), /text\/html/);
    assert.equal(page.headers.get('content-security-policy'), "default-src 'self'");
    assert.equal(await page.text(), '<h1>Admin</h1>');
    const status = await new Promise((resolve, reject) => {
      http.get({ host: '127.0.0.1', port, path: '/%2e%2e%2foutside.txt' }, (response) => {
        response.resume();
        resolve(response.statusCode);
      }).on('error', reject);
    });
    assert.equal(status, 403);
    assert.equal((await fetch(`http://127.0.0.1:${port}/missing.html`)).status, 404);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    rmSync(root, { recursive: true, force: true });
  }
});
