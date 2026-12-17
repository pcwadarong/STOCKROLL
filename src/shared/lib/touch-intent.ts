/** How far a finger moves before it counts as a drag rather than a tap, in CSS pixels. */
const SLOP = 8;

/**
 * What a finger that landed on a sideways control is doing, from how far it has moved.
 * @param dx horizontal distance from where it landed
 * @param dy vertical distance from where it landed
 * @returns `undecided` until it has moved far enough, then `drag` (sideways) or `scroll`
 */
export const touchIntent = (dx: number, dy: number): 'undecided' | 'drag' | 'scroll' => {
  const across = Math.abs(dx);
  const along = Math.abs(dy);
  if (Math.max(across, along) < SLOP) return 'undecided';
  return across > along ? 'drag' : 'scroll';
};
