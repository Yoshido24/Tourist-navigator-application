import { rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { buildNetlifySite } from './build-netlify.mjs';

const output = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve('dist', 'android-admin');

buildNetlifySite(output);
for (const file of [
  'user.html', 'guide.html', 'admin.html',
  'apps/web/index.html', 'apps/web/user.html',
  'apps/mobile/guide-auth.html', 'apps/mobile/guide-login.html', 'apps/mobile/guide-signup.html', 'apps/mobile/partner-access.html',
  'apps/desktop/admin-access.html', 'apps/desktop/admin.html', 'apps/desktop/barangay-admin.html',
  'apps/desktop/resort-manager.html', 'apps/desktop/resort-signup.html'
]) {
  rmSync(path.join(output, file), { force: true });
}
writeFileSync(path.join(output, 'index.html'), `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Montalban Admin</title>
    <script>window.location.replace('apps/mobile/admin-access.html');</script>
  </head>
  <body><a href="apps/mobile/admin-access.html">Open admin portal</a></body>
</html>
`);
