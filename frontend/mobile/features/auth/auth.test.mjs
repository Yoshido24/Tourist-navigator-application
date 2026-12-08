import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('guide auth pages load assets from their feature folder', () => {
  const login = readFileSync(new URL('../../../../apps/mobile/guide-login.html', import.meta.url), 'utf8');
  const signup = readFileSync(new URL('../../../../apps/mobile/guide-signup.html', import.meta.url), 'utf8');
  const portalStyles = readFileSync(new URL('../../css/portal.css', import.meta.url), 'utf8');

  assert.match(login, /frontend\/mobile\/features\/auth\/guide-login\.js/);
  assert.match(signup, /frontend\/mobile\/features\/auth\/guide-signup\.js/);
  assert.match(portalStyles, /@import url\("\.\.\/features\/auth\/auth\.css"\);/);
});
