// Things puppets say. {n} is the name of whoever they are talking to.
export const LINES = {
  dontPress: ["Don't.", "{n}. Don't.", 'Think of the ducks, {n}.', "I'm not saying don't. I'm saying please don't.", 'My mother is watching, {n}.', 'Put the hand down, {n}.', 'We were having such a nice evening.', 'I have a very bad feeling and a very small pension.', 'Last time there was a goose.', "It's a trap. I built it. Kidding. Unless?", "You don't need the money, {n}.", 'Walk away, {n}. Roll away. Whatever your legs do.'],
  doPress: ['Press it, coward.', "It's fine. It's probably cake.", 'Statistically, {n}, somebody has to.', "I'd press it. If it were my turn. Which it is not.", 'What is the worst that could happen? Do not answer.', "Trust me, {n}. I'm felt.", 'The button likes you, {n}.', 'Free money, {n}. Look at it. So free.', "It's basically a doorbell."],
  myTurn: ['Everybody stay calm.', 'I have a system.', 'My hand is doing this on its own.', 'Hmm. Hmmmm.', 'Nobody breathe.', 'What if I just touched it a little?', 'I could stop any time.'],
  passed: ['Not today, button.', 'I choose peace. And cowardice.', 'Your problem now.', 'Enjoy the lamp.', 'I was never here.', 'Wisdom. That was wisdom.'],
  pressed: ['WORTH IT.', 'I regret everything!', 'It was slippery!', 'My finger sneezed!', 'Oh no. Oh yes. Oh no.', 'I was told there would be cake!'],
  event: ['WHY.', 'I blame {n}.', 'This is exactly what I said would happen.', 'Who designed this?', 'Is that covered by the insurance?', 'Nobody touch anything!', '{n}, what did you DO?'],
  goose: ['Is it gone?', 'It is looking at me.', 'nice goose', 'I am not talking. This is not talking.', 'SHHHH! ...oh no.'],
  ducks: ['So many ducks.', 'I can hear them thinking.', 'This one knows my name.'],
  pigeon: ['Is it qualified?', 'It has more experience than you.', 'Psst. Pigeon. Bread if you pass.', 'I trust this pigeon with my life.', 'It looked at me. It knows.', 'Why does it get a turn?'],
  potato: ['HOT HOT HOT!', 'I do not want this!', 'Who bakes these?', 'Catch! No reason!', 'It is ticking! Potatoes do not tick!'],
  tinyMe: ['HELLO? DOWN HERE!', 'I am regular sized! You are all large!', 'Lift me, you cowards!'],
  lift: ['Up you go, tiny.', 'Do not drool on me.'],
  promised: ['A deal is a deal, {n}.', 'I keep my word. Mostly by accident.'],
  welched: ['I had my fingers crossed. I have no fingers.', 'Coins? What coins? Who are you?', 'My lawyer is also felt, {n}.', 'You believed me? That is adorable, {n}.'],
  danger: ['This could be the one.', 'It is ticking. Is it ticking? It was not ticking before.', 'Tell my stool I loved it.', "Press eighteen onwards, that's how they get you."],
  offerPass: ['{c} coins if you pass, {n}.', 'Pass, {n}, and {c} coins fall out of my sleeve.'],
  offerPress: ['{c} coins if you press it, {n}.', 'I will pay {c} coins to watch you suffer, {n}.'],
};
/** Buttons in the player's quick chat. The goose counts these as talking. */
export const QUICK = ["Don't.", 'Press it!', 'Trust me.', "I'll pay you.", 'Liar!', 'Was that you?', 'Ha!', 'Nooooo'];

/** What a chicken's sentences come out as. Same rhythm, same punctuation, no information. */
export function bok(text) {
  let i = 0;
  const out = String(text).replace(/[\p{L}\p{N}'’]+/gu, (w) => {
    const b = w.length > 6 ? 'bagawk' : ['bok', 'bok', 'buk', 'bok', 'bagawk'][(i + w.length) % 5];
    i++;
    if (w.length > 1 && w === w.toUpperCase() && w !== w.toLowerCase()) return b.toUpperCase();
    return w[0] !== w[0].toLowerCase() ? b[0].toUpperCase() + b.slice(1) : b;
  });
  return (i ? out : 'Bok.').slice(0, 140);
}
