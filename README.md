# Don't Press the Button

A party game for 3 to 6 felt puppets and one red button. On your turn you have ten
seconds to press or pass. Pressing pays, then does something. Passing makes it worse.

![The table](docs/table.png)

## Run it

**Windows, nothing to install:** download [DontPressTheButton.exe](https://github.com/Gear-Box-Git/DontPressTheButton/releases/latest/download/DontPressTheButton.exe)
and double-click it. Your browser opens by itself.
Keep the small black window open while you play. The program is not signed, so Windows may warn you
first: choose More info, then Run anyway. If the firewall asks, allow private networks so phones can join.

**From the code, on any system:**

You need [Node.js](https://nodejs.org) 20 or newer.

```
npm install
npm start
```

Open http://localhost:3000. Computer players fill any empty stool, so you can start alone.
Use another port with `PORT=8080 npm start`.

## Ways to play

- **Play now:** you against the computer. Nothing leaves your browser.
- **Online:** make a room and send friends the link. Everyone is in first person with voice chat.
- **Sofa:** put it on the TV. Phones on the same wifi scan the square and become controllers.
- **Audience:** viewers open the viewer link and vote on what the next press will do.
- **Night shift:** one player, one button, ten minutes, one voice.

Mouse, touch, arrow keys or a gamepad stick moves your hand. Space presses, P passes, hold 1 to 4
for gestures, Enter to talk, M to mute.

## Playing with friends in other houses

Browsers only allow microphones on `https` pages (or `localhost`), so put the game on a host that
gives you https. Any host that runs Node and allows WebSockets works. It must be a single
instance, because rooms live in memory. A `Dockerfile` and a `render.yaml` are included.

Voice travels directly between players. Some strict networks block that; to get through them, supply a TURN relay:

```
ICE_SERVERS='[{"urls":"turn:turn.example.com:3478","username":"me","credential":"secret"}]' npm start
```

Without a microphone the game still works: you can listen, type, and use the quick phrases.

## Changing the numbers

Every odd, coin amount and timer is in [`shared/config.js`](shared/config.js), with comments.
Most of them can also be changed per room with **House rules** in the lobby.
To see what a change does to the balance, play a few hundred matches in seconds:

```
npm run simulate -- 200 5
```

That prints match length, passes per press (the concept aims for about two), winner's coins,
how often each event shows up and how often each dare succeeds.

## For developers

- `npm test` runs the rule, room and server tests.
- `npm run build:exe` makes the Windows program, then `npm run build:zip` a zip of that program plus the source.
- GitHub Actions runs the tests and builds both on every pull request. Each merge to `main` publishes them
  as a new [release](https://github.com/Gear-Box-Git/DontPressTheButton/releases) ([`build.yml`](.github/workflows/build.yml)).
- `npm run build:single` packs solo play and Night Shift into one HTML file in `dist/`.
- `http://localhost:3000/?fast` makes solo matches short.
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) explains how it fits together.
- [`docs/DECISIONS.md`](docs/DECISIONS.md) lists what was chosen where the concept left a gap.
