// Where things are in the room, in metres-ish. Shared so the referee knows when a
// hand is over the button and the renderer draws it in the same place.
export const TABLE = { radius: 2.05, y: 1.3 };
export const SEAT_RADIUS = 2.62;
export const BUTTON_Y = 1.92; // top of the red dome
export const PUPPET = { eyeY: 2.62, headY: 2.5, shoulderY: 1.92, stoolY: 0.95 };

/** Seat 0 sits at the front (towards +z). Seats run clockwise seen from above. */
export function seatAngle(seat, n) {
  return Math.PI / 2 + (seat / n) * Math.PI * 2;
}
export function seatPos(seat, n, r = SEAT_RADIUS) {
  const a = seatAngle(seat, n);
  return [Math.cos(a) * r, Math.sin(a) * r];
}
/** x positions of the button boxes: one normally, two during Two Buttons. */
export const buttonXs = (count) => (count > 1 ? [-0.72, 0.72] : [0]);

export function overButton(hand, count = 1) {
  if (!hand) return -1;
  const xs = buttonXs(count);
  for (let i = 0; i < xs.length; i++) {
    if (Math.hypot(hand[0] - xs[i], hand[2]) < 0.55 && hand[1] > 1.6) return i;
  }
  return -1;
}
/** Resting place for a seat's right hand on the table. */
export function restHand(seat, n) {
  const a = seatAngle(seat, n);
  const r = TABLE.radius - 0.28;
  const s = -0.2; // a touch to the puppet's own right
  return [Math.cos(a + s) * r, TABLE.y + 0.1, Math.sin(a + s) * r];
}
/** Middle of a seat's coin pile. */
export function coinSpot(seat, n) {
  const a = seatAngle(seat, n);
  const r = TABLE.radius - 0.55;
  return [Math.cos(a + 0.2) * r, TABLE.y, Math.sin(a + 0.2) * r];
}
