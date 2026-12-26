// Serves the game and hosts the rooms. No build step and no database.
//   npm start            then open http://localhost:3000
//   PORT=8080 npm start  to use another port
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Room } from '../shared/room.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json' };
// Only these folders are reachable from the web, each under its own prefix.
const MOUNTS = [
  ['/shared/', 'shared'],
  ['/vendor/three/addons/', 'node_modules/three/examples/jsm'],
  ['/vendor/three/', 'node_modules/three/build'],
  ['/vendor/qrcode/', 'node_modules/qrcode-generator/dist'],
  ['/fonts/dela/', 'node_modules/@fontsource/dela-gothic-one/files'],
  ['/fonts/figtree/', 'node_modules/@fontsource/figtree/files'],
  ['/', 'client'],
];
const PAGES = { '/': '/index.html', '/phone': '/phone.html', '/watch': '/index.html' };

function lanAddress() {
  for (const list of Object.values(os.networkInterfaces())) for (const a of list ?? []) if (a.family === 'IPv4' && !a.internal) return a.address;
  return null;
}

/** ICE_SERVERS may hold a JSON array of RTCIceServer objects, for example a TURN relay. */
function iceServers() {
  try { if (process.env.ICE_SERVERS) return JSON.parse(process.env.ICE_SERVERS); } catch { console.warn('ICE_SERVERS is not valid JSON, ignoring it.'); }
  return [{ urls: 'stun:stun.l.google.com:19302' }];
}

const CODE_LETTERS = 'BCDFGHJKLMNPQRSTVWXZ'; // no vowels, so no accidental words

export function createServer({ port = 3000, host, config = {}, tickMs = 50, quiet = false, now = () => performance.now(), maxRooms = 500, readFile = (rel) => fs.readFile(path.join(ROOT, rel)) } = {}) {
  const rooms = new Map();
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x');
      let p = path.posix.normalize(decodeURIComponent(url.pathname));
      if (p === '/api/info') {
        res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
        return res.end(JSON.stringify({ lan: lanAddress(), port: server.address().port, ice: iceServers() }));
      }
      if (p === '/healthz') return res.end('ok');
      p = PAGES[p.replace(/(.)\/$/, '$1')] ?? p;
      const [prefix, dir] = MOUNTS.find(([m]) => p.startsWith(m));
      const base = path.join(ROOT, dir);
      const file = path.join(base, p.slice(prefix.length));
      if (!file.startsWith(base + path.sep)) throw new Error('outside');
      const body = await readFile(path.relative(ROOT, file).replaceAll('\\', '/'));
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': prefix.startsWith('/vendor') || prefix.startsWith('/fonts') ? 'public, max-age=86400' : 'no-cache', 'x-content-type-options': 'nosniff' });
      res.end(body);
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('Nothing here. Not even a button.');
    }
  });

  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });
  let ids = 0;
  wss.on('connection', (ws) => {
    const cid = `c${++ids}`;
    let room = null, budget = 80, last = now();
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => {});
    const send = (m) => {
      // Hands and eyes are only worth sending fresh. Skip them for a slow connection.
      if (ws.readyState !== 1 || (m.k === 'poses' && ws.bufferedAmount > 32768)) return;
      ws.send(JSON.stringify(m));
    };
    ws.on('message', (raw) => {
      const t = now();
      budget = Math.min(120, budget + (t - last) * 0.08); last = t;
      if (--budget < 0) return;
      let m;
      try { m = JSON.parse(raw); } catch { return; }
      if (!m || typeof m !== 'object') return;
      try {
        if (m.k === 'hello') {
          if (room) return;
          let r;
          if (m.create) {
            if (rooms.size >= maxRooms) return send({ k: 'refused', why: 'Every room is busy. Try again in a minute.' });
            let code;
            do code = Array.from({ length: 4 }, () => CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)]).join(''); while (rooms.has(code));
            r = new Room({ code, mode: m.create.mode, now: t, config });
            rooms.set(code, r);
          } else r = rooms.get((typeof m.code === 'string' ? m.code : '').toUpperCase().trim());
          if (!r) return send({ k: 'refused', why: 'No room with that code. Check the four letters.' });
          r.now = t;
          if (r.join(cid, send, m)) room = r;
        } else room?.handle(cid, m);
      } catch (e) { console.error('message failed', m?.k, e); }
    });
    ws.on('close', () => { room?.leave(cid); room = null; });
  });

  const ticker = setInterval(() => {
    const t = now();
    for (const [code, r] of rooms) {
      if (!r.clients.size) {
        // An empty room waits two minutes in case somebody's wifi is only sulking.
        if (t - r.emptySince > 120000) rooms.delete(code);
        continue;
      }
      try { r.tick(t); } catch (e) {
        console.error('room', code, 'broke', e);
        r.broadcast({ k: 'bye', why: 'The room fell over. Sorry. Please start a new one.' });
        rooms.delete(code);
      }
    }
  }, tickMs);
  const heart = setInterval(() => {
    for (const ws of wss.clients) { if (!ws.alive) ws.terminate(); else { ws.alive = false; ws.ping(); } }
  }, 15000);

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      const p = server.address().port;
      if (!quiet) {
        console.log(`\n  Don't Press the Button\n\n  On this computer:   http://localhost:${p}`);
        const lan = lanAddress();
        if (lan) console.log(`  Phones on your wifi: http://${lan}:${p}`);
        console.log('\n  Voice chat with other computers needs https. See README.md.\n');
      }
      resolve({ server, rooms, port: p, close: () => new Promise((r) => { clearInterval(ticker); clearInterval(heart); for (const c of wss.clients) c.terminate(); wss.close(); server.close(r); }) });
    });
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  createServer({ port: +(process.env.PORT || 3000) }).catch((e) => {
    console.error(e.code === 'EADDRINUSE' ? 'That port is already in use. Try: PORT=3001 npm start' : e);
    process.exit(1);
  });
}
