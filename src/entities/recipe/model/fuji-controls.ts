import { formatSigned, readScale, type Scale } from '@/shared/lib/field-value';

import type { GridPoint } from './shift-grid';
import { FUJI_RANGES, FUJI_WHITE_BALANCES } from './systems';

/**
 * White balance settings that are neither a preset nor a color temperature: measured ones. The
 * X-T50 manual lists Custom 1–3.
 */
export const FUJI_CUSTOM_WHITE_BALANCES = ['Custom 1', 'Custom 2', 'Custom 3'] as const;

/**
 * Every white balance the picker lists by name, in the X-T50 menu's order (White Priority comes
 * before Auto there). The color temperature follows the custom settings in that menu.
 */
export const FUJI_WHITE_BALANCE_CHOICES: readonly string[] = [
  'Auto White Priority',
  'Auto',
  'Auto Ambience Priority',
  ...FUJI_CUSTOM_WHITE_BALANCES,
  ...FUJI_WHITE_BALANCES.slice(3),
];

/** The R and B steps of the white balance shift grid. */
export const WB_SHIFT: Scale = FUJI_RANGES.wbShiftR!;

/**
 * Reads the stored R and B shift as a point on the grid: red across, blue up, as on the camera.
 * A shift with only one of the two set still shows; the other counts as 0 for where the point
 * sits.
 * @param r stored red shift
 * @param b stored blue shift
 * @returns the point, `empty` when neither is set, or `other` when either cannot be shown
 */
export const readShift = (r: string | undefined, b: string | undefined) => {
  const red = readScale(r, WB_SHIFT);
  const blue = readScale(b, WB_SHIFT);
  if (red.kind === 'other' || blue.kind === 'other') return { kind: 'other' } as const;
  if (red.kind === 'empty' && blue.kind === 'empty') return { kind: 'empty' } as const;
  return {
    kind: 'value',
    value: {
      x: red.kind === 'value' ? red.value : 0,
      y: blue.kind === 'value' ? blue.value : 0,
    },
  } as const;
};

/**
 * Works out what to store when a point is picked on the grid. An axis that was set and did not
 * move keeps its text exactly as stored ("3" stays "3"); one that moved, or was not set, is
 * written signed.
 * @param stored the stored `wbShiftR` and `wbShiftB` text
 * @param next the picked point
 * @returns only the fields to change
 */
export const shiftChanges = (
  stored: { wbShiftR?: string; wbShiftB?: string },
  next: GridPoint,
): Partial<Record<'wbShiftR' | 'wbShiftB', string>> =>
  Object.fromEntries(
    (
      [
        ['wbShiftR', next.x],
        ['wbShiftB', next.y],
      ] as const
    ).flatMap(([key, value]) => {
      const now = readScale(stored[key], WB_SHIFT);
      return now.kind === 'value' && now.value === value ? [] : [[key, formatSigned(value)]];
    }),
  );

/**
 * Writes a stored shift for reading, one axis after the other. An axis the grid can show is
 * written signed; any other text is written as stored.
 * @param r stored red shift
 * @param b stored blue shift
 * @returns text such as "R +3 · B -5" or "R +3 · B not set"
 */
export const shiftSummary = (r: string | undefined, b: string | undefined) => {
  const part = (axis: string, text: string | undefined) => {
    const trimmed = text?.trim() ?? '';
    if (!trimmed) return `${axis} not set`;
    const reading = readScale(trimmed, WB_SHIFT);
    return `${axis} ${reading.kind === 'value' ? formatSigned(reading.value) : trimmed}`;
  };
  return `${part('R', r)} · ${part('B', b)}`;
};

const spoken = (value: number) => (value < 0 ? `−${-value}` : formatSigned(value));

/**
 * Says a grid point the way a screen reader should announce it.
 * @param shift the point
 * @returns text such as "Red +3, Blue −2"
 */
export const shiftLabel = ({ x, y }: GridPoint) => `Red ${spoken(x)}, Blue ${spoken(y)}`;
