import { rmSync } from 'node:fs';
import path from 'node:path';
import { buildNetlifySite } from './build-netlify.mjs';

const output = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve('dist', 'desktop-app');
buildNetlifySite(output);
for (const file of [
  'index.html', 'user.html', 'guide.html', 'admin.html',
  'apps/web/index.html', 'apps/web/user.html', 'apps/web/legal.html',
  'apps/mobile/partner-access.html', 'apps/mobile/guide-auth.html',
  'apps/mobile/guide-login.html', 'apps/mobile/guide-signup.html', 'apps/mobile/guide.html',
  'apps/desktop/resort-manager.html', 'apps/desktop/resort-signup.html'
]) {
  rmSync(path.join(output, file), { force: true });
}
