# How it fits together

Plain ES modules, no build step. Node serves files and hosts rooms (`server/index.js`).
Three.js draws. The browser import map gives `three` and `three/addons/`.

- `shared/` runs on the server AND in the browser. `match.js` is the referee (all rules),
  `events.js` the 19 events, `dares.js`, `bots.js`, `room.js` (seats, clients, modes),
  `config.js` (every tunable number), `layout.js` (where things are), `characters.js`, `lines.js`.
- `client/net.js` gives the UI one connection object, either a WebSocket or an in-browser `Room` (solo play).
- `client/stage/stage.js` is the 3D scene. It knows nothing about the network or HTML.
- `client/main.js` is menus, HUD, input and glue. `client/phone.*` is the sofa controller.
- `client/audio.js` sound and music (all synthesised), `client/voice.js` WebRTC voice chat.
- `client/night/` is Night Shift.

World space: y up, table centre at the origin, table top at `TABLE.y`. Seat positions from `seatPos(seat, n)`.
Seat numbers increase clockwise ("left"). All match times are in ms on the room clock; the client keeps
`state.now` in step by adding elapsed time, so `state.now` can always be compared with `phaseEnds`, `openAt`, `until`.

## Messages to the client
`welcome {code, you, token, role, now}`, `refused {why, watch}`, `bye {why}`, `room {r}`, `state {s}` (see `Match.view`),
`fx {f: [...]}` one-shot happenings (see `emit(` calls in `match.js`, plus `say {p,text,bot}` and `react {e,p}` from `room.js`),
`poses {p: {pid: [hx,hy,hz, gx,gy,gz, poseIndex, voice]}}` about 15 times a second (`POSES` in `room.js`), `rtc {from,d}`, `pong`.

## Messages from the client
`hello {role: player|screen|viewer, code | create:{mode}, name, char, token}`, `act {a}` (see `Match.act`),
`pose {h:[x,y,z], g:[x,y,z], p, v}`, `say {text}`, `me {name,char}`, `setup {size,mode,rules}`, `start`, `lobby`,
`kick {who}`, `vote {i}`, `react {e}`, `accuse {who}`, `rtc {to,d}`, `ping {t}`.

## Stage (`client/stage/stage.js`)
```js
const stage = await createStage(canvas, { quality: 'low'|'medium'|'high' });
stage.resize(w, h, dpr);
stage.setPlayers(list, n)   // [{id, name, char, seat}], n = seats at the table; keeps puppets that persist, animates seat moves
stage.setView({ kind: 'seat', pid } | { kind: 'room' } | { kind: 'menu' } | { kind: 'night' })
stage.setState(state|null)  // latest Match.view (null in the lobby)
stage.fx(list)              // one-shot happenings
stage.setPose(pid, { h, g, p, v })     // remote hands/eyes, smoothed inside
stage.point(x, y)           // local pointer in -1..1; moves own hand + eyes at once; returns { h, g } to send
stage.setLocalPose(poseName, voice)    // own gesture and mouth
stage.pick(x, y)            // {type:'button',i}|{type:'cake'}|{type:'pinkduck'}|{type:'duck'}|{type:'coin',i}|{type:'puppet',pid}|null
stage.headOnScreen(pid)     // {x, y, visible} in CSS pixels, just above the head, for speech bubbles
stage.frame(dt)             // seconds; animates and draws
stage.setQuality(q); stage.dispose();
```
`stage.fx` and `setState` pass through to effects (`client/stage/effects.js`):
```js
const effects = createEffects(ctx);
effects.setState(state); effects.fx(item); effects.update(dt, time); effects.pick(raycaster) // hit or null
effects.dispose();
```
`ctx` = `{ THREE, scene, camera, quality, puppets: Map<pid, Puppet>, room, state(), seatCount(), localPid(), shake(amount), env }`
Puppet: `{ id, char, root (Group at the seat, facing the table), body, head (Group), handWorld(v3), headWorld(v3), offset: {pos: Vector3, rot: Euler, scale: number, visible} }`.
Effects move puppets ONLY through `puppet.offset` (added on top of the seat transform each frame) and `puppet.expression` (null = automatic).
Room: `{ setLights({level: 0..1, dark: bool, danger: 0..1}), setCounter(n|null), button(i) -> {group, dome}, stools: Object3D[] by seat, floorHole(seat, open 0..1), coinPiles.visible }`.
