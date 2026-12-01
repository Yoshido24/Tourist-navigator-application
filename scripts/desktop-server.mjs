import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp'
};

export async function startDesktopServer(root, port = 43172) {
  const directory = path.resolve(root);
  const headersFile = await readFile(path.join(directory, '_headers'), 'utf8');
  const csp = headersFile.split(/\r?\n/).find((line) => line.trim().startsWith('Content-Security-Policy:'));
  if (!csp) throw new Error('Desktop content security policy is missing.');
  const server = createServer(async (request, response) => {
    let pathname;
    try {
      pathname = decodeURIComponent(request.url.split('?')[0]);
    } catch {
      response.writeHead(400).end('Invalid URL');
      return;
    }
    const file = path.resolve(directory, `.${pathname}`);
    if (!file.startsWith(`${directory}${path.sep}`)) {
      response.writeHead(403).end('Forbidden');
      return;
    }
    try {
      const contents = await readFile(file);
      response.writeHead(200, {
        'Content-Type': contentTypes[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'Content-Security-Policy': csp.trim().slice('Content-Security-Policy:'.length).trim(),
        'X-Content-Type-Options': 'nosniff'
      }).end(contents);
    } catch (error) {
      if (error.code === 'ENOENT' || error.code === 'EISDIR') {
        response.writeHead(404).end('Not found');
      } else {
        console.error('Desktop file read failed:', error);
        response.writeHead(500).end('Unable to load app file');
      }
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  return server;
}
