// One way to talk to a room, whether it lives on a server or inside this page.
// Both kinds return { send(message), close(), setPaused(bool), local }.
import { Room } from '../shared/room.js';

const keep = {
  get(k) { try { return sessionStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { sessionStorage.setItem(k, v); } catch { /* private window */ } },
};

/** A private room in this tab. Can be paused, needs no network. */
export function openLocal({ hello, on, config = {}, mode = 'standard' }) {
  const room = new Room({ code: 'SOLO', mode, config, now: 0, poseMs: 50 });
  let t = 0, last = performance.now(), paused = false, closed = false;
  // A copy each way, so nobody can scribble on the referee's notes.
  const deliver = (m) => { if (!closed) on(JSON.parse(JSON.stringify(m))); };
  const timer = setInterval(() => {
    const n = performance.now(), dt = Math.min(250, n - last);
    last = n;
    if (!paused) { t += dt; room.tick(t); }
  }, 50);
  queueMicrotask(() => room.join('me', deliver, hello));
  return {
    local: true, room,
    send(m) { if (!closed) room.handle('me', JSON.parse(JSON.stringify(m))); },
    setPaused(p) { paused = p; },
    close() { closed = true; clearInterval(timer); },
  };
}

/** A room on the server. Reconnects by itself and gets the same stool back. */
export function openRemote({ hello, on, onDown = () => {} }) {
  let ws = null, closed = false, tries = 0, code = hello.code, retry = 0, joined = false;
  const connect = () => {
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    ws.onopen = () => {
      const h = { ...hello, k: 'hello' };
      if (joined || !h.create) { delete h.create; h.code = code; h.token = keep.get(`dptb:${code}`) ?? undefined; }
      ws.send(JSON.stringify(h));
    };
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.k === 'welcome') {
        joined = true; tries = 0; code = m.code;
        if (m.token) keep.set(`dptb:${code}`, m.token);
      }
      if (m.k === 'bye' || m.k === 'refused') { closed = true; ws.close(); }
      on(m);
    };
    ws.onclose = () => {
      if (closed) return;
      if (!joined && tries > 1) { closed = true; return on({ k: 'refused', why: 'Could not reach the game server.' }); }
      if (tries > 9) { closed = true; return on({ k: 'bye', why: 'The connection is gone. The button wins this one.' }); }
      onDown();
      retry = setTimeout(connect, Math.min(8000, 400 * 2 ** tries++));
    };
  };
  connect();
  return {
    local: false,
    send(m) { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); },
    setPaused() {},
    close() { closed = true; clearTimeout(retry); ws?.close(); },
  };
}
