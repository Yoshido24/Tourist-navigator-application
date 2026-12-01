import { rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { buildNetlifySite } from './build-netlify.mjs';

const output = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve('dist', 'android');

buildNetlifySite(output);
for (const file of [
  'user.html', 'guide.html', 'admin.html',
  'apps/web/index.html', 'apps/web/user.html',
  'apps/desktop/admin-access.html', 'apps/desktop/admin.html', 'apps/desktop/barangay-admin.html'
]) {
  rmSync(path.join(output, file), { force: true });
}
writeFileSync(path.join(output, 'index.html'), `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Montalban Partners</title>
    <script>window.location.replace('apps/mobile/partner-access.html');</script>
  </head>
  <body><a href="apps/mobile/partner-access.html">Open the partner portal</a></body>
</html>
`);
