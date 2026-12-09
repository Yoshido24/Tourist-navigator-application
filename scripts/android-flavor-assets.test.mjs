import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

for (const [flavor, expectedPortal] of [
  ['partners', 'apps/mobile/partner-access.html'],
  ['admin', 'apps/mobile/admin-access.html']
]) {
  test(`${flavor} Android flavor packages its own portal entry point`, () => {
    const indexPath = path.join(root, 'android-partners', 'app', 'src', flavor, 'assets', 'public', 'index.html');

    assert.equal(existsSync(indexPath), true, `${flavor} flavor should have separate Capacitor assets`);
    assert.match(readFileSync(indexPath, 'utf8'), new RegExp(expectedPortal.replaceAll('/', '\\/')));
  });
}
