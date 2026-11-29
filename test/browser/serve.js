import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';

const root = resolve('dist');
const prefix = '/gifticon-pocket/';
const mediaTypes = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png',
  svg: 'image/svg+xml', webp: 'image/webp', wasm: 'application/wasm', webmanifest: 'application/manifest+json' };

createServer(async (request, response) => {
  const { pathname } = new URL(request.url, 'http://localhost');
  const file = resolve(root, pathname.slice(prefix.length) || 'index.html');
  if (request.method === 'GET' && pathname.startsWith(prefix) && file.startsWith(root + sep)) {
    try {
      const body = await readFile(file);
      response.writeHead(200, { 'Content-Type': mediaTypes[file.split('.').pop()] || 'application/octet-stream' });
      response.end(body);
      return;
    } catch (error) {
      if (error.code !== 'ENOENT') console.error(error);
    }
  }
  response.writeHead(404).end();
}).listen(Number(process.argv[2]), () => console.log('ready'));
