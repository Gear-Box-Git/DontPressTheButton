// Flat little portraits of the puppets, for menus and phones.
import { CHARACTERS, CHAR } from '/shared/characters.js';

export function face(id) {
  const c = CHAR[id] ?? CHARACTERS[0];
  const hats = {
    propeller: '<path d="M27 27a23 15 0 0 1 46 0z" fill="#d81e18"/><path d="M50 13V6" stroke="#1c1710" stroke-width="4"/><ellipse cx="50" cy="6" rx="21" ry="4" fill="#ffcd1c"/>',
    sailor: '<path d="M30 7h40l4 19H26z" fill="#fff6dc"/><rect x="22" y="24" width="56" height="6" rx="3" fill="#f0b02c"/>',
    party: '<path d="M50 1 67 29H33z" fill="#f0b02c"/><circle cx="50" cy="4" r="5" fill="#fff"/>',
    bear: `<circle cx="20" cy="27" r="14" fill="${c.color}"/><circle cx="80" cy="27" r="14" fill="${c.color}"/><circle cx="20" cy="27" r="8" fill="#0002"/><circle cx="80" cy="27" r="8" fill="#0002"/>`,
    twigs: '<path d="M50 26V8M50 24 36 8M50 24 64 8M50 26 27 15M50 26 73 15" stroke="#6b2412" stroke-width="6" stroke-linecap="round" fill="none"/>',
    glasses: '',
  };
  const rims = c.hat === 'glasses' ? '<g fill="none" stroke="#1c1710" stroke-width="5"><circle cx="36" cy="49" r="17"/><circle cx="66" cy="49" r="17"/></g>' : '';
  return `<svg viewBox="0 0 100 100" aria-hidden="true">${c.hat === 'bear' ? hats.bear : ''}<circle cx="50" cy="59" r="38" fill="${c.color}"/>${c.hat === 'bear' ? '' : hats[c.hat]}<circle cx="36" cy="49" r="14" fill="#fff"/><circle cx="66" cy="49" r="14" fill="#fff"/><circle cx="40" cy="50" r="5.5" fill="#1c1710"/><circle cx="62" cy="50" r="5.5" fill="#1c1710"/>${rims}<path d="M40 77q11 7 22 0" fill="none" stroke="#1c1710" stroke-width="4" stroke-linecap="round"/></svg>`;
}
