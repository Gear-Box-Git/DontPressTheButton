import { EVENT_IDS } from '../shared/events.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import WebSocket from 'ws';
import { createServer } from '../server/index.js';

const FAST = {
  turn: { seconds: 0.5, gapSeconds: 0.01, suspenseSeconds: 0.01 }, death: { from: 3, to: 4, seconds: 0.05 },
  bots: { thinkSeconds: [0.02, 0.05], grabSeconds: [0.02, 0.05] },
  events: Object.fromEntries(EVENT_IDS.map((id) => [id, { seconds: 0.05, landSeconds: 0.01, danceSeconds: 0.05, popSeconds: 0.02, sniffSeconds: 0.02, fuseSeconds: [0.05, 0.1], fallSeconds: 0.02, stirSeconds: 0.02, burpSeconds: 0.02 }])),
};
FAST.events.goose = { introSeconds: 0.05, staySeconds: 0.2 };

let s;
test.before(async () => { s = await createServer({ port: 0, quiet: true, config: FAST, tickMs: 10 }); });
test.after(() => s.close());

function connect(hello) {
  const ws = new WebSocket(`ws://127.0.0.1:${s.port}/ws`);
  const c = { ws, got: [], waits: [], send: (m) => ws.send(typeof m === 'string' ? m : JSON.stringify(m)), last: (k) => c.got.filter((m) => m.k === k).at(-1) };
  ws.on('message', (r) => { const m = JSON.parse(r); c.got.push(m); c.waits = c.waits.filter((w) => { if (!w.fn(m)) return true; w.ok(m); return false; }); });
  c.wait = (fn, ms = 20000) => {
    const old = c.got.find(fn); if (old) return Promise.resolve(old);
    return new Promise((ok, no) => { const t = setTimeout(() => no(new Error('timed out waiting')), ms); c.waits.push({ fn, ok: (m) => { clearTimeout(t); ok(m); } }); });
  };
  ws.on('open', () => hello && c.send({ k: 'hello', ...hello }));
  return c;
}
const over = (m) => m.k === 'state' && m.s.phase === 'over';

test('two people and a viewer play a whole match over real sockets, then a rematch', async () => {
  const a = connect({ create: { mode: 'standard' }, name: 'Ann', char: 'mina' });
  const { code } = await a.wait((m) => m.k === 'welcome');
  assert.match(code, /^[A-Z]{4}$/);
  const b = connect({ code: ` ${code.toLowerCase()} `, name: 'Bob' }), v = connect({ code, role: 'viewer' });
  await Promise.all([b, v].map((c) => c.wait((m) => m.k === 'welcome')));
  a.send({ k: 'setup', size: 4 }); a.send({ k: 'start' });
  const ends = await Promise.all([a, b, v].map((c) => c.wait(over)));
  assert.deepEqual(ends[0].s.result, ends[1].s.result); assert.deepEqual(ends[0].s.result, ends[2].s.result);
  assert.equal(ends[0].s.players.length, 4); assert.ok([3, 4].includes(ends[0].s.presses));
  const n = a.got.length; a.send({ k: 'start' });
  await a.wait((m) => a.got.indexOf(m) >= n && over(m));
  for (const c of [a, b, v]) c.ws.close();
});

test('wrong code is refused and the same socket can try again', async () => {
  const a = connect({ code: 'AAAA' }); await a.wait((m) => m.k === 'refused');
  a.send({ k: 'hello', create: {} }); await a.wait((m) => m.k === 'welcome'); a.ws.close();
});

test('reconnect with the token gets the same stool', async () => {
  const a = connect({ create: {} }); const w = await a.wait((m) => m.k === 'welcome'); a.ws.terminate();
  const b = connect({ code: w.code, token: w.token }); assert.equal((await b.wait((m) => m.k === 'welcome')).you, w.you); b.ws.close();
});

test('rubbish on the socket is survived and floods are dropped', async () => {
  const a = connect({ create: {} }); await a.wait((m) => m.k === 'welcome');
  for (const m of ['', '{', 'null', '[]', '1', '"x"', '{"k":"hello"}', '{"k":"act"}', '{"k":"say","text":{"toString":1}}', '{"k":"me","name":{"toString":1}}', '{"__proto__":{"k":"start"}}']) a.send(m);
  await new Promise((r) => setTimeout(r, 300));
  for (let i = 0; i < 600; i++) a.send({ k: 'ping', t: i });
  await new Promise((r) => setTimeout(r, 400));
  const pongs = a.got.filter((m) => m.k === 'pong').length;
  assert.ok(pongs > 20 && pongs < 250, `${pongs} answered`);
  const big = connect(); await new Promise((r) => big.ws.on('open', r));
  const closed = new Promise((r) => big.ws.on('close', r)); big.ws.on('error', () => {}); big.send('x'.repeat(70000)); await closed;
  assert.equal(s.rooms.size > 0, true); a.ws.close();
});

const raw = (path) => new Promise((ok, no) => {
  const k = net.connect(s.port, '127.0.0.1', () => k.write(`GET ${path} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`));
  let d = ''; k.on('data', (x) => { d += x; }); k.on('end', () => ok(d)); k.on('error', no);
});
test('files outside the public folders cannot be read', async () => {
  for (const p of ['/../package.json', '/..%2fpackage.json', '/%2e%2e/%2e%2e/etc/passwd', '/shared/../server/index.js', '/shared/..%2f..%2fpackage.json', '/shared/%2e%2e%2fpackage.json', '/vendor/three/../../package.json', '/vendor/three/..%5c..%5cpackage.json', '/server/index.js', '/package.json', '/.git/config', '/%00', '/%', '//', '/shared/', '/shared', 'http://evil/../package.json']) {
    assert.match(await raw(p), /^HTTP\/1\.1 404/, p);
  }
  assert.match(await raw('/shared/config.js'), /^HTTP\/1\.1 200[\s\S]*text\/javascript/);
  assert.match(await raw('/vendor/three/three.module.js'), /^HTTP\/1\.1 200/);
  const info = await (await fetch(`http://127.0.0.1:${s.port}/api/info`)).json(); assert.equal(info.port, s.port);
});
