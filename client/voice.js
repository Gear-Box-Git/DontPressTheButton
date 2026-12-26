// Voice chat. Everyone connects directly to everyone else with WebRTC, and the room only
// passes the introductions along. Works without a microphone: you just listen.
//
// Roles are fixed so two people never offer at once: of any pair, the lower id calls and the
// other answers. Whoever turns voice on later says hello, which makes the caller call (again).
const WORKLET = `
class Pitch extends AudioWorkletProcessor {
  static get parameterDescriptors() { return [{ name: 'rate', defaultValue: 1, minValue: 0.4, maxValue: 2.5, automationRate: 'k-rate' }]; }
  constructor() { super(); this.n = 8192; this.b = new Float32Array(this.n); this.w = 0; this.p = 0; this.win = 2048; this.mix = 0; }
  read(d) {
    const x = this.w - d + this.n * 2, i = Math.floor(x), f = x - i, m = this.n - 1;
    return this.b[i & m] * (1 - f) + this.b[(i + 1) & m] * f;
  }
  process(ins, outs, par) {
    const x = ins[0][0], y = outs[0][0], r = par.rate[0];
    const want = Math.abs(r - 1) > 0.01 ? 1 : 0;
    for (let k = 0; k < y.length; k++) {
      const v = x ? x[k] : 0;
      this.b[this.w & (this.n - 1)] = v;
      // Two readers slide through a short window and cross-fade so the joins are hidden.
      this.p = (this.p + (1 - r) / this.win + 1) % 1;
      const q = (this.p + 0.5) % 1, a = Math.sin(Math.PI * this.p) ** 2;
      const wet = this.read(2 + this.p * this.win) * a + this.read(2 + q * this.win) * (1 - a);
      this.mix += (want - this.mix) * 0.002;
      y[k] = v * (1 - this.mix) + wet * this.mix;
      this.w++;
    }
    for (let c = 1; c < outs[0].length; c++) outs[0][c].set(y);
    return true;
  }
}
registerProcessor('puppet-pitch', Pitch);`;

const worklets = new WeakMap(); // context -> Promise<boolean>
function loadWorklet(ctx) {
  if (!worklets.has(ctx)) {
    worklets.set(ctx, (async () => {
      if (!ctx.audioWorklet) return false;
      const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }));
      try { await ctx.audioWorklet.addModule(url); return true; } catch { return false; } finally { URL.revokeObjectURL(url); }
    })());
  }
  return worklets.get(ctx);
}

function meter(ctx) {
  const node = ctx.createAnalyser();
  node.fftSize = 1024;
  const buf = new Float32Array(node.fftSize);
  return { node, db() {
    node.getFloatTimeDomainData(buf);
    let s = 0;
    for (const v of buf) s += v * v;
    return 10 * Math.log10(s / buf.length + 1e-10);
  } };
}
const toLevel = (db) => Math.max(0, Math.min(1, (db + 55) / 40));

/** Decides when somebody is talking, against however noisy their room is. */
export function speechDetector({ margin = 10, minDb = -50, hangMs = 350, attackMs = 90 } = {}) {
  let floor = -60, above = 0, quietAt = 0, on = false, last = null;
  return (db, now) => {
    const dt = last === null ? 0 : Math.min(250, now - last);
    last = now;
    if (db <= -95) { above = 0; } // digital silence says nothing about the room
    else floor += (db - floor) * (db < floor ? 1 - Math.exp(-dt / 150) : 1 - Math.exp(-dt / (on ? 20000 : 5000)));
    if (db > Math.max(minDb, floor + margin)) {
      above += dt;
      if (above >= attackMs) { on = true; quietAt = now + hangMs; }
    } else { above = 0; if (on && now >= quietAt) on = false; }
    return on;
  };
}

export function createVoice({ audioContext: ctx, send, iceServers = [], onLevel = () => {}, onSpeaking = () => {}, onError = () => {}, destination = ctx.destination }) {
  const out = ctx.createGain();
  out.connect(destination);
  const peers = new Map(); // pid -> { pid, pc, n, ice, tx, chain, muted, retry, timer }
  let me = null, wanted = [], on = false, run = 0, muted = false, speaking = false;
  let mic = null, micMeter = null, micSource = null, timer = null;
  let pitchOk = false, routing = () => ({ pan: 0, rate: 1 });
  const mutes = new Set();

  const caller = (pid) => String(me) < String(pid);
  const track = () => mic?.getAudioTracks()[0] ?? null;

  function buildChain(p, stream) {
    dropChain(p);
    // Chrome only feeds remote audio into WebAudio while some media element is playing it.
    const el = new Audio();
    el.muted = true; el.srcObject = stream;
    el.play().catch(() => {});
    const src = ctx.createMediaStreamSource(stream), m = meter(ctx), gain = ctx.createGain();
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
    let shift;
    if (pitchOk) shift = new AudioWorkletNode(ctx, 'puppet-pitch', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 1, channelCountMode: 'explicit' });
    else { shift = ctx.createBiquadFilter(); shift.type = 'peaking'; shift.Q.value = 0.8; } // no worklets: at least tint the voice
    src.connect(m.node);
    src.connect(shift).connect(gain).connect(pan).connect(out);
    p.chain = { el, src, meter: m, gain, pan, shift };
    route(p);
  }
  function dropChain(p) {
    if (!p.chain) return;
    const { el, src, shift, gain, pan } = p.chain;
    el.srcObject = null;
    for (const n of [src, shift, gain, pan]) n.disconnect();
    p.chain = null;
    onLevel(p.pid, 0);
  }
  function route(p) {
    if (!p.chain) return;
    const r = (typeof routing === 'function' ? routing(p.pid) : routing?.[p.pid]) ?? {};
    const rate = Math.max(0.5, Math.min(2, r.rate || 1)), t = ctx.currentTime, { chain } = p;
    chain.gain.gain.setTargetAtTime(mutes.has(p.pid) ? 0 : 1, t, 0.03);
    chain.pan.pan?.setTargetAtTime(Math.max(-1, Math.min(1, r.pan || 0)), t, 0.08);
    if (chain.shift.parameters) chain.shift.parameters.get('rate').setTargetAtTime(rate, t, 0.03);
    else { chain.shift.frequency.value = rate > 1 ? 2600 : 260; chain.shift.gain.value = Math.min(14, Math.abs(Math.log2(rate)) * 18); }
  }

  function hangUp(p) {
    clearTimeout(p.timer);
    dropChain(p);
    if (p.pc) { p.pc.onicecandidate = p.pc.ontrack = p.pc.onconnectionstatechange = null; p.pc.close(); }
    p.pc = null; p.n = null; p.ice = [];
  }
  function connect(p, n) {
    hangUp(p);
    p.n = n;
    const pc = p.pc = new RTCPeerConnection({ iceServers });
    pc.onicecandidate = (e) => { if (e.candidate) send(p.pid, { n, ice: e.candidate.toJSON() }); };
    pc.ontrack = (e) => buildChain(p, e.streams[0] ?? new MediaStream([e.track]));
    pc.onconnectionstatechange = () => {
      if (p.pc !== pc) return;
      clearTimeout(p.timer);
      if (pc.connectionState === 'connected') p.retry = 0;
      if (pc.connectionState === 'failed') again(p, 200);
      if (pc.connectionState === 'disconnected') again(p, 4000); // often heals by itself
    };
    return pc;
  }
  /** Start over after a wait. The caller calls back, the other side asks to be called. */
  function again(p, ms) {
    clearTimeout(p.timer);
    const wait = Math.min(30000, ms * 2 ** p.retry++);
    p.timer = setTimeout(() => {
      if (!on || peers.get(p.pid) !== p) return;
      if (caller(p.pid)) call(p); else send(p.pid, { hello: 1 });
    }, wait);
  }
  async function call(p) {
    const n = Math.random().toString(36).slice(2, 10), pc = connect(p, n);
    try {
      p.tx = pc.addTransceiver('audio', { direction: 'sendrecv' });
      await p.tx.sender.replaceTrack(track());
      await pc.setLocalDescription();
      if (p.pc === pc) send(p.pid, { n, sdp: pc.localDescription.toJSON() });
    } catch (e) { if (p.pc === pc) { console.warn('voice call failed', e); again(p, 1500); } }
  }
  async function signal(from, d) {
    if (!on || !d || from === me) return;
    let p = peers.get(from);
    if (d.bye) { if (p) { hangUp(p); p.retry = 0; } return; }
    if (!p) { if (!wanted.includes(from)) return; p = add(from); }
    try {
      if (d.hello) { if (caller(from)) { p.retry = 0; await call(p); } return; }
      if (d.sdp?.type === 'offer') {
        if (caller(from)) return; // not their job
        const pc = connect(p, d.n);
        await pc.setRemoteDescription(d.sdp);
        if (p.pc !== pc) return;
        p.tx = pc.getTransceivers()[0];
        p.tx.direction = 'sendrecv';
        await p.tx.sender.replaceTrack(track());
        await flushIce(p, pc);
        await pc.setLocalDescription();
        if (p.pc === pc) send(from, { n: d.n, sdp: pc.localDescription.toJSON() });
      } else if (d.sdp?.type === 'answer') {
        const { pc } = p;
        if (!pc || d.n !== p.n || pc.signalingState !== 'have-local-offer') return;
        await pc.setRemoteDescription(d.sdp);
        await flushIce(p, pc);
      } else if (d.ice && d.n === p.n) {
        if (p.pc?.remoteDescription) await p.pc.addIceCandidate(d.ice); else p.ice.push(d.ice);
      }
    } catch (e) { if (p.pc) { console.warn('voice signal failed', e); again(p, 1500); } }
  }
  async function flushIce(p, pc) {
    const list = p.ice; p.ice = [];
    for (const c of list) if (p.pc === pc) await pc.addIceCandidate(c).catch(() => {});
  }

  const add = (pid) => { const p = { pid, pc: null, n: null, ice: [], tx: null, chain: null, retry: 0, timer: null }; peers.set(pid, p); return p; };
  function sync() {
    if (!on) return;
    for (const [pid, p] of peers) if (!wanted.includes(pid)) { hangUp(p); peers.delete(pid); }
    for (const pid of wanted) if (!peers.has(pid)) {
      const p = add(pid);
      if (caller(pid)) call(p); else send(pid, { hello: 1 });
    }
  }

  const detect = speechDetector();
  function listen() {
    let level = 0, talk = false;
    if (micMeter) {
      const db = muted ? -100 : micMeter.db();
      level = muted ? 0 : toLevel(db);
      talk = detect(db, performance.now()) && !muted;
    }
    onLevel('me', talk ? level : 0);
    if (talk !== speaking) { speaking = talk; onSpeaking(talk); }
    for (const p of peers.values()) if (p.chain) onLevel(p.pid, mutes.has(p.pid) ? 0 : toLevel(p.chain.meter.db()));
  }

  async function openMic() {
    if (!navigator.mediaDevices?.getUserMedia) {
      onError(isSecureContext ? 'This browser has no microphone support. You can still listen.' : 'Microphones only work on https or localhost. You can still listen and type.');
      return null;
    }
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (e) {
      onError({ NotAllowedError: 'The microphone is blocked. You can still listen, or allow it in the address bar.', NotFoundError: 'No microphone found. You can still listen.' }[e.name] ?? 'The microphone would not start. You can still listen.');
      return null;
    }
  }

  const api = {
    /** Resolves true with a microphone, false when only listening. */
    async start() {
      if (on) return !!mic;
      on = true;
      const id = ++run;
      ctx.resume?.().catch(() => {});
      const [ok, stream] = await Promise.all([loadWorklet(ctx), openMic()]);
      if (id !== run) { stream?.getTracks().forEach((t) => t.stop()); return false; }
      pitchOk = ok; mic = stream;
      if (mic) {
        track().enabled = !muted;
        micSource = ctx.createMediaStreamSource(mic);
        micMeter = meter(ctx);
        micSource.connect(micMeter.node);
        track().addEventListener('ended', () => { if (id === run) onError('The microphone was unplugged. You can still listen.'); });
      }
      timer = setInterval(listen, 50);
      sync();
      return !!mic;
    },
    stop() {
      if (!on) return;
      on = false; run++;
      clearInterval(timer);
      for (const p of peers.values()) { send(p.pid, { bye: 1 }); hangUp(p); }
      peers.clear();
      micSource?.disconnect();
      mic?.getTracks().forEach((t) => t.stop());
      mic = micSource = micMeter = null;
      onLevel('me', 0);
      if (speaking) { speaking = false; onSpeaking(false); }
    },
    /** list: [{ pid }] of everybody who is a person. Yourself may be included. */
    setPeers(list, myPid) {
      if (me !== null && myPid !== me) { for (const p of peers.values()) hangUp(p); peers.clear(); }
      me = myPid;
      wanted = list.map((x) => x.pid ?? x.id ?? x).filter((x) => x && x !== me);
      sync();
    },
    signal,
    setMuted(v) { muted = !!v; if (track()) track().enabled = !muted; },
    mutePeer(pid, v) { if (v) mutes.add(pid); else mutes.delete(pid); const p = peers.get(pid); if (p) route(p); },
    setVolume(v) { out.gain.setTargetAtTime(Math.max(0, Math.min(1.5, v)), ctx.currentTime, 0.03); },
    /** pid -> { pan: -1..1, rate: 0.5..2 }. Call again whenever seats or the voice swap change. */
    setRouting(r) { routing = r ?? (() => ({})); for (const p of peers.values()) route(p); },
    state() {
      return { on, mic: !!mic, muted, speaking, pitch: pitchOk, peers: [...peers.values()].map((p) => ({ pid: p.pid, state: p.pc?.connectionState ?? 'waiting', audio: !!p.chain, muted: mutes.has(p.pid), db: p.chain ? Math.round(p.chain.meter.db()) : null })) };
    },
  };
  return api;
}
