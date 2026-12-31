// Every number worth arguing about lives here. None of them have been playtested
// with real people yet, so change them freely. Hosts can also change most of them
// per room from "House rules" in the lobby, without touching this file.
//
// Times are in seconds, coins are whole coins, odds are percentages.

export const CONFIG = {
  players: { min: 3, max: 6 },

  turn: {
    seconds: 10,
    // Short breath between turns so people can see whose go it is.
    gapSeconds: 0.7,
    // From the hand landing on the button to the event being named.
    suspenseSeconds: 1.9,
  },

  coins: {
    start: 3,
    potStart: 1,
    perPass: 1,
    dare: 5,
  },

  // Rows are lamps lit (0 to 5). Columns are kind, odd, cruel, disaster.
  // Each row must add up to 100. The number of rows also sets the number of lamps.
  odds: [
    [50, 35, 15, 0],
    [40, 35, 20, 5],
    [30, 35, 25, 10],
    [20, 35, 30, 15],
    [15, 25, 35, 25],
    [10, 20, 35, 35],
  ],

  // The button dies on a hidden press, picked evenly from this range.
  death: { from: 18, to: 24, loseFraction: 0.5, seconds: 7 },

  events: {
    // Turn any event off by listing its id here, e.g. ['goose', 'snitch'].
    disabled: [],

    payday: { coins: 2, seconds: 4 },
    cake: { coins: 3, seconds: 12, landSeconds: 1.6 },
    umbrella: { seconds: 4 },
    refund: { coins: 1, seconds: 4.5 },
    ducks: { coins: 5, seconds: 18, landSeconds: 2.2 },
    // `seconds` is how long the winner gets to be smug.
    disco: { coins: 4, landSeconds: 1.6, danceSeconds: 8, seconds: 3.5, maxMovesPerSecond: 8 },
    toast: { maxCoins: 4, popSeconds: 1.9, seconds: 5.5 },

    chairs: { seconds: 5 },
    gravity: { seconds: 15, landSeconds: 1.2, maxCatchesPerSecond: 6 },
    lights: { laps: 1, seconds: 3.5 },
    twobuttons: { laps: 1, seconds: 4, fakeCost: 1 },
    horse: { laps: 1, seconds: 5 },
    kevin: { laps: 1, seconds: 4.5 },
    upside: { laps: 1, seconds: 4 },
    bighead: { laps: 1, seconds: 4 },
    // The pigeon makes up its mind this far into the turn, as a share of the clock.
    pigeon: { seconds: 4.5, decides: [0.35, 0.75], pressChance: 0.5 },

    bill: { coinsEach: 2, seconds: 5 },
    trapdoor: { turns: 1, seconds: 4.5 },
    snitch: { seconds: 7 },
    tiny: { turns: 2, seconds: 4.5 },
    pie: { turns: 1, seconds: 4.5 },
    sneeze: { coins: 5, sniffSeconds: 2.4, seconds: 5.5 },
    chicken: { turns: 2, coins: 2, seconds: 5 },
    // The fuse is random and secret. `holdSeconds` is the least time anybody has to hold it.
    potato: { coins: 5, landSeconds: 2, fuseSeconds: [6, 14], holdSeconds: 0.5, seconds: 3 },
    // The goose arrives, then stays while play carries on around it.
    goose: { coins: 3, introSeconds: 4.5, staySeconds: 20, cooldownSeconds: 1.8 },

    tax: { loseFraction: 0.5, seconds: 5.5 },
    water: { presses: 3, seconds: 5 },
    robin: { seconds: 5.5 },
    hotseat: { seconds: 3.5 },
    twice: { seconds: 4 },
    cow: { coins: 4, fallSeconds: 3, seconds: 6.5 },
    soup: { stirSeconds: 3.4, seconds: 6.5 },
    blackhole: { coinsEach: 3, burpSeconds: 4, seconds: 7 },
  },

  deals: { maxCoins: 9, settleSeconds: 8 },

  bots: {
    // Chance that an average bot presses at 0, 1, 2 ... lamps. Aims for about
    // two passes before each press, which is what the concept asks for.
    pressChance: [0.14, 0.24, 0.4, 0.56, 0.7, 1],
    // From the first press that could be the last, multiply the above by this.
    fearFactor: 0.6,
    thinkSeconds: [2, 7],
    grabSeconds: [1.6, 5.5],
    catchesPerSecond: 1.1,
    movesPerSecond: [2, 5],
    potatoSeconds: [0.7, 2.2],
    chatterChance: 0.4,
    dealChance: 0.08,
    keepsWord: 0.6,
  },

  audience: {
    // With nobody watching, a canned crowd votes so the mode still works alone.
    cannedVoters: 7,
  },

  night: {
    minutes: 10,
    wagePerMinute: 1,
    chore: 1,
    // What the voice offers for a press, at the start and at the end.
    bribeStart: 1,
    bribeEnd: 100,
  },
};

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

/** Deep copy of the defaults with a room's overrides on top. */
export function withOverrides(over = {}, base = CONFIG) {
  const out = structuredClone(base);
  (function merge(a, b) {
    for (const k of Object.keys(b || {})) {
      if (!Object.hasOwn(a, k)) continue;
      if (isObj(a[k]) && isObj(b[k])) merge(a[k], b[k]);
      else if (!isObj(a[k]) && !isObj(b[k])) a[k] = b[k];
    }
  })(out, over);
  return out;
}

const num = (v, lo, hi, d) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);

/** The overrides a host may set from the lobby. Anything else is dropped. */
export function cleanRules(r = {}) {
  const c = CONFIG;
  const out = {
    turn: { seconds: num(r.turn?.seconds, 3, 60, c.turn.seconds) },
    coins: {
      start: Math.round(num(r.coins?.start, 0, 20, c.coins.start)),
      potStart: Math.round(num(r.coins?.potStart, 0, 10, c.coins.potStart)),
      perPass: Math.round(num(r.coins?.perPass, 0, 10, c.coins.perPass)),
      dare: Math.round(num(r.coins?.dare, 0, 30, c.coins.dare)),
    },
    death: {},
    events: { disabled: [] },
  };
  out.death.from = Math.round(num(r.death?.from, 1, 60, c.death.from));
  out.death.to = Math.max(out.death.from, Math.round(num(r.death?.to, 1, 60, c.death.to)));
  if (Array.isArray(r.events?.disabled)) out.events.disabled = r.events.disabled.filter((x) => typeof x === 'string').slice(0, 100);
  const ok = Array.isArray(r.odds) && r.odds.length === c.odds.length
    && r.odds.every((row) => Array.isArray(row) && row.length === 4 && row.every((v) => Number.isFinite(v) && v >= 0 && v <= 100)
      && Math.abs(row.reduce((a, b) => a + b, 0) - 100) < 0.01);
  if (ok) out.odds = r.odds.map((row) => [...row]);
  return out;
}
