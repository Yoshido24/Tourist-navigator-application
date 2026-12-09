import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

test('builds an Android site that opens the guide and resort partner portal', () => {
  const output = mkdtempSync(path.join(os.tmpdir(), 'navigator-android-'));
  try {
    execFileSync(process.execPath, ['scripts/build-android.mjs', output]);
    const index = readFileSync(path.join(output, 'index.html'), 'utf8');
    assert.match(index, /apps\/mobile\/partner-access\.html/);
    for (const file of [
      'apps/mobile/partner-access.html',
      'apps/mobile/guide-login.html',
      'apps/mobile/guide.html',
      'apps/desktop/resort-manager.html',
      'apps/desktop/resort-signup.html',
      'frontend/shared/js/state.js',
      'frontend/shared/js/app-activity.js',
      'frontend/shared/css/app-activity.css'
    ]) {
      assert.equal(existsSync(path.join(output, file)), true, `${file} should be bundled`);
    }
    for (const directory of ['android', 'backend', 'node_modules', 'supabase']) {
      assert.equal(existsSync(path.join(output, directory)), false, `${directory} should not be bundled`);
    }
    for (const file of [
      'apps/web/index.html',
      'apps/web/user.html',
      'apps/desktop/admin-access.html',
      'apps/desktop/admin.html',
      'apps/desktop/barangay-admin.html',
      'apps/mobile/admin-access.html',
      'apps/mobile/admin-index.html',
      'apps/mobile/admin.html',
      'apps/mobile/barangay-admin.html'
    ]) {
      assert.equal(existsSync(path.join(output, file)), false, `${file} should not be bundled`);
    }
    const partnerAccess = readFileSync(path.join(output, 'apps', 'mobile', 'partner-access.html'), 'utf8');
    assert.match(partnerAccess, /Tour guide/);
    assert.match(partnerAccess, /Resort owner/);
    assert.doesNotMatch(partnerAccess, /Admin portal|admin-access\.html/);
    assert.equal(existsSync(path.join(output, 'apps', 'web', 'legal.html')), true);
    const legal = readFileSync(path.join(output, 'apps', 'web', 'legal.html'), 'utf8');
    assert.doesNotMatch(legal, /href="index\.html"/);
    assert.match(legal, /partner-access\.html/);
  } finally {
    rmSync(output, { recursive: true, force: true });
  }
});
