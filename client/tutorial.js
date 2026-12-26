// A real match against two very calm puppets, with a coach. Each step waits for the
// player to do the thing rather than read about it.
export const TUTORIAL_CONFIG = {
  turn: { seconds: 90 },
  death: { from: 50, to: 50 },
  bots: { pressChance: [-9, -9, -9, -9, -9, 1], thinkSeconds: [1.6, 2.4], dealChance: 0, chatterChance: 0.2 },
  events: { disabled: ['cake', 'umbrella', 'refund', 'ducks', 'chairs', 'gravity', 'lights', 'voices', 'twobuttons', 'bill', 'trapdoor', 'snitch', 'tiny', 'goose', 'tax', 'water', 'robin', 'hotseat', 'twice'] },
};

const mine = (s, me) => s.phase === 'turn' && s.turn === me;

/** Each step: title, text, and done(ctx) where ctx = { s, me, seen: Set of fx kinds by me since the step began, hovered } */
export const STEPS = [
  { title: 'This is your hand', text: 'Move it over the red button and hold it there. Do not press. Everyone at the table can see you doing this.', done: (c) => c.hovered > 1.2 },
  { title: 'Now chicken out', text: 'Choose Pass. It adds a coin to the pot, and lights a lamp.', done: (c) => c.seen.has('pass'), block: 'press' },
  { title: 'Watch the lamps', text: 'The others are passing too. More lamps means more coins, and a much nastier surprise when somebody finally presses.', done: (c) => mine(c.s, c.me) },
  { title: 'Go on, then', text: 'Three lamps, four coins. Press the button. We both know you want to.', done: (c) => c.seen.has('press'), block: 'pass' },
  { title: 'Every press sets something off', text: 'There are twenty events. Some are lovely. This one is lovely. Do not get used to it.', done: (c) => c.age > 5 && c.s.phase !== 'event' && c.s.phase !== 'pressed' },
  { title: 'Bribery is allowed', text: 'Choose another puppet and slip them a coin, or promise them some. Nobody has to keep a promise.', done: (c) => c.seen.has('gift') || c.seen.has('offer') },
  { title: 'You have a secret', text: 'Your dare is in the bottom right corner, worth five coins at the end. So is everybody else\'s. Trust nobody.', done: (c) => c.age > 6 },
  { title: 'One press is the last', text: 'Somewhere between press 18 and 24 the button dies, and whoever pressed it loses half their coins. Most coins wins. That is everything.', end: true },
];
