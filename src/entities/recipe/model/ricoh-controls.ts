import type { Scale, ValueReading } from '@/shared/lib/field-value';

import type { GridPoint } from './shift-grid';

/** Steps of the white balance fine adjustment: ±14 on the A–B and G–M axes (manuals). */
export const WB_COMPENSATION: Scale = { min: -14, max: 14, step: 1 };

// Amber and green are the plus ends, as on the camera's grid: amber right, green up.
const AXES = {
  a: { axis: 'x', sign: 1 },
  b: { axis: 'x', sign: -1 },
  g: { axis: 'y', sign: 1 },
  m: { axis: 'y', sign: -1 },
} as const;

// Each run of spaces can match one way only, so a long one does not slow the search down.
const STEP = /(?<![a-z])([abgm])\s*(?:[:=]\s*)?((?:[+-]\s*)?\d{1,2})(?!\d|[.,]\d)/gi;
const BETWEEN_STEPS = /^[\s,;:/|·&]*$/;

/**
 * Takes every "A:10" and "G4" out of a text.
 * @param text text such as "Daylight, A:10 G:4"
 * @returns the steps found per axis, signed so amber and green are positive, the text that is
 *   left, and whether an axis was given twice
 */
export const takeCompensation = (text: string) => {
  const found: Partial<GridPoint> = {};
  let twice = false;
  const rest = text.replace(STEP, (_whole, letter: string, number: string) => {
    const { axis, sign } = AXES[letter.toLowerCase() as keyof typeof AXES];
    if (found[axis] !== undefined) twice = true;
    // `|| 0` turns the -0 of "B:0" into 0.
    found[axis] = sign * Number(number.replace(/\s+/g, '')) || 0;
    return ' ';
  });
  return { found, rest, twice };
};

const across = (value: number) => `${value < 0 ? 'B' : 'A'}:${Math.abs(value)}`;
const up = (value: number) => `${value < 0 ? 'M' : 'G'}:${Math.abs(value)}`;

/**
 * Writes a compensation the way recipes do, e.g. "A:10 G:4" or "B:3 M:2".
 * @param point steps per axis, signed so amber and green are positive; an axis that was not
 *   given is left out rather than written as zero
 * @returns the text to store
 */
export const compensationText = ({ x, y }: Partial<GridPoint>) =>
  [x !== undefined && across(x), y !== undefined && up(y)].filter(Boolean).join(' ');

const within = (value: number | undefined) =>
  value === undefined || (value >= WB_COMPENSATION.min && value <= WB_COMPENSATION.max);

/**
 * Reads a stored compensation as a point on the grid. "A:10 G:4", "a10 g4" and the camera's own
 * "G4:A10" are the same point. With only one axis given, the other counts as 0 for where the
 * point sits.
 * @param text stored value
 * @returns the point, `empty` when nothing is stored, or `other` for text the grid cannot show
 */
export const readCompensation = (text: string | undefined): ValueReading<GridPoint> => {
  if (!text?.trim()) return { kind: 'empty' };
  const { found, rest, twice } = takeCompensation(text);
  const none = found.x === undefined && found.y === undefined;
  if (none || twice || !BETWEEN_STEPS.test(rest) || !within(found.x) || !within(found.y))
    return { kind: 'other' };
  return { kind: 'value', value: { x: found.x ?? 0, y: found.y ?? 0 } };
};

/**
 * Says a grid point the way a screen reader should announce it.
 * @param point the point
 * @returns text such as "Amber 10, Magenta 2"
 */
export const compensationLabel = ({ x, y }: GridPoint) =>
  `${x < 0 ? 'Blue' : 'Amber'} ${Math.abs(x)}, ${y < 0 ? 'Magenta' : 'Green'} ${Math.abs(y)}`;
