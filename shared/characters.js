export const CHARACTERS = [
  { id: 'fern', name: 'Fern', color: '#5fe0b4', hat: 'propeller', voice: 1.15, blurb: 'Has never once been told no.' },
  { id: 'otto', name: 'Otto', color: '#2f8be0', hat: 'sailor', voice: 0.72, blurb: 'Admiral of nothing. Follows orders badly.' },
  { id: 'gus', name: 'Gus', color: '#7a3fd0', hat: 'party', voice: 0.9, blurb: 'Thinks every day is his birthday.' },
  { id: 'mina', name: 'Mina', color: '#ff6aa8', hat: 'bear', voice: 1.4, blurb: 'Will press it. Already has.' },
  { id: 'pip', name: 'Pip', color: '#ff8245', hat: 'twigs', voice: 1.6, blurb: 'Nervous. Correct to be.' },
  { id: 'edna', name: 'Edna', color: '#f4e8cc', hat: 'glasses', voice: 0.82, blurb: 'Has read the safety manual aloud. Twice.' },
];
export const CHAR = Object.fromEntries(CHARACTERS.map((c) => [c.id, c]));
