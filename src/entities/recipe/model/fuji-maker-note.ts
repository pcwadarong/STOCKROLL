import { formatSigned, onScale, type Scale, scaleText } from '@/shared/lib/field-value';

import { FUJI_WHITE_BALANCE_CHOICES } from './fuji-controls';
import type { ParsedRecipeText } from './parse-recipe-text';
import type { RecipeSettings } from './recipe';
import { FUJI_RANGES, type FUJI_SIMULATIONS, writtenLabels } from './systems';
import { whiteBalanceMisfit } from './white-balance';

/*
 * Tag numbers and codes follow ExifTool's table (https://exiftool.org/TagNames/FujiFilm.html);
 * Fujifilm publishes none. Checked against five X-T50 JPEGs (firmware 1.32), one of them compared
 * with the recipe it was shot with. Not yet seen in a real file: a highlight or shadow above 0, a
 * color temperature, a clarity other than 0, D-Range Priority and a tinted monochrome.
 */
const TAG = {
  sharpness: 0x1001,
  whiteBalance: 0x1002,
  saturation: 0x1003,
  colorTemperature: 0x1005,
  wbShift: 0x100a,
  noiseReduction: 0x100e,
  clarity: 0x100f,
  shadow: 0x1040,
  highlight: 0x1041,
  grainStrength: 0x1047,
  colorChrome: 0x1048,
  warmCool: 0x1049,
  magentaGreen: 0x104b,
  grainSize: 0x104c,
  colorChromeFxBlue: 0x104e,
  filmMode: 0x1401,
  dynamicRangeSetting: 0x1402,
  dynamicRange: 0x1403,
  rangePriority: 0x1443,
  rangePriorityAuto: 0x1444,
  rangePriorityFixed: 0x1445,
} as const;

type Codes<T> = Readonly<Record<number, T>>;
type Simulation = (typeof FUJI_SIMULATIONS)[number];

const FILM_MODES: Codes<Simulation> = {
  0x000: 'PROVIA / Standard',
  0x120: 'ASTIA / Soft',
  0x200: 'Velvia / Vivid',
  0x400: 'Velvia / Vivid',
  0x500: 'PRO Neg. Std',
  0x501: 'PRO Neg. Hi',
  0x600: 'Classic Chrome',
  0x700: 'ETERNA / Cinema',
  0x800: 'Classic Neg.',
  0x900: 'ETERNA Bleach Bypass',
  0xa00: 'Nostalgic Neg.',
  0xb00: 'REALA ACE',
};

// The camera writes a monochrome simulation where the color setting would be, and no film mode.
const MONOCHROME_MODES: Codes<Simulation> = {
  0x300: 'Monochrome',
  0x310: 'Sepia',
  0x500: 'ACROS',
  0x501: 'ACROS + R',
  0x502: 'ACROS + Ye',
  0x503: 'ACROS + G',
};
const isMonochrome = (code: number) =>
  (code >= 0x300 && code <= 0x310) || (code >= 0x500 && code <= 0x503);

const COLORS: Codes<number> = {
  0x000: 0,
  0x080: 1,
  0x100: 2,
  0x0c0: 3,
  0x0e0: 4,
  0x180: -1,
  0x400: -2,
  0x4c0: -3,
  0x4e0: -4,
};
const SHARPNESS: Codes<number> = {
  0x00: -4,
  0x01: -3,
  0x02: -2,
  0x82: -1,
  0x03: 0,
  0x84: 1,
  0x04: 2,
  0x05: 3,
  0x06: 4,
};
const NOISE_REDUCTION: Codes<number> = {
  0x000: 0,
  0x180: 1,
  0x100: 2,
  0x1c0: 3,
  0x1e0: 4,
  0x280: -1,
  0x200: -2,
  0x2c0: -3,
  0x2e0: -4,
};
// 0x200 is "Cloudy" in ExifTool's table; the camera's menu calls that setting Shade.
const WHITE_BALANCES: Codes<string> = {
  0x000: 'Auto',
  0x001: 'Auto White Priority',
  0x002: 'Auto Ambience Priority',
  0x100: 'Daylight',
  0x200: 'Shade',
  0x300: 'Fluorescent 1',
  0x301: 'Fluorescent 2',
  0x302: 'Fluorescent 3',
  0x400: 'Incandescent',
  0x600: 'Underwater',
  0xf00: 'Custom 1',
  0xf01: 'Custom 2',
  0xf02: 'Custom 3',
};
const KELVIN_CODE = 0xff0;
const LEVELS: Codes<string> = { 0: 'Off', 32: 'Weak', 64: 'Strong' };
// The small grain has strengths of its own, as well as being named by the size tag.
const GRAIN_LEVELS: Codes<string> = {
  0: 'Off',
  16: 'Weak',
  32: 'Weak',
  48: 'Strong',
  64: 'Strong',
};
const GRAIN_SIZES: Codes<string> = { 16: 'Small', 32: 'Large' };
const RANGES: Codes<string> = { 100: 'DR100', 200: 'DR200', 400: 'DR400' };
const PRIORITIES: Codes<string> = { 1: 'Weak', 2: 'Strong' };

const HEADER = 'FUJIFILM';
const ENTRY_SIZE = 12;
// TIFF number types: how many bytes each takes and how it is read. Text and fractions are left
// out because no recipe setting is stored as one.
const READERS: Codes<[size: number, read: (view: DataView, at: number) => number]> = {
  1: [1, (view, at) => view.getUint8(at)],
  3: [2, (view, at) => view.getUint16(at, true)],
  4: [4, (view, at) => view.getUint32(at, true)],
  6: [1, (view, at) => view.getInt8(at)],
  8: [2, (view, at) => view.getInt16(at, true)],
  9: [4, (view, at) => view.getInt32(at, true)],
};
/** No setting holds more numbers than the two of the white balance shift. */
const MAX_NUMBERS = 2;

/**
 * Reads the numbers of every tag. Entries whose place lies outside the data are passed over, so a
 * file cut short gives fewer settings instead of wrong ones.
 */
const readTags = (bytes: Uint8Array) => {
  const tags = new Map<number, number[]>();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const opening = String.fromCharCode(...bytes.subarray(0, HEADER.length));
  if (opening !== HEADER || view.byteLength < HEADER.length + 4) return tags;
  // Offsets count from the start of the maker note, and are little-endian whatever the rest of
  // the file uses.
  const start = view.getUint32(HEADER.length, true);
  if (start + 2 > view.byteLength) return tags;
  const entries = view.getUint16(start, true);
  for (let index = 0; index < entries; index += 1) {
    const at = start + 2 + index * ENTRY_SIZE;
    if (at + ENTRY_SIZE > view.byteLength) break;
    const reader = READERS[view.getUint16(at + 2, true)];
    const count = view.getUint32(at + 4, true);
    if (!reader || count < 1 || count > MAX_NUMBERS) continue;
    const [size, read] = reader;
    const from = size * count <= 4 ? at + 8 : view.getUint32(at + 8, true);
    if (from + size * count > view.byteLength) continue;
    tags.set(
      view.getUint16(at, true),
      Array.from({ length: count }, (_, offset) => read(view, from + offset * size)),
    );
  }
  return tags;
};

/**
 * Newer cameras store the shift in twentieths, older ones as it is. A step of 1 is already 20 in
 * the first case, so a pair within the menu's range can only be the second.
 */
const shiftSteps = (shift: readonly number[], { max }: Scale) =>
  shift.every(value => Math.abs(value) <= max) ? shift : shift.map(value => value / 20);

/**
 * Every field a photo decides. A photo records the whole look, so reading one replaces all of
 * these: a value left over from before would make a recipe that was never shot.
 */
export const FUJI_PHOTO_FIELDS: readonly string[] = [
  'simulation',
  'grainStrength',
  'grainSize',
  'colorChrome',
  'colorChromeFxBlue',
  'whiteBalance',
  'wbShiftR',
  'wbShiftB',
  'dynamicRange',
  'toneCurve',
  'highlight',
  'shadow',
  'color',
  'monochromeColor',
  'sharpness',
  'noiseReduction',
  'clarity',
];

/**
 * Reads the recipe settings a Fujifilm camera wrote into a photo. Only what the file records is
 * returned: a code that is not known, or a value the form cannot hold, goes to `unread` with the
 * reason, and nothing is worked out from the picture or from other values. Exposure compensation
 * is left out because it belongs to the one shot.
 * @param bytes the photo's EXIF maker note
 * @returns settings keyed like the Fujifilm fields, and what could not be used. Both are empty
 *   when the maker note is not Fujifilm's
 */
export const parseFujiMakerNote = (bytes: Uint8Array): ParsedRecipeText => {
  const tags = readTags(bytes);
  const labels = writtenLabels('fujifilm');
  const settings: RecipeSettings = {};
  const unread: string[] = [];

  const first = (tag: number) => tags.get(tag)?.[0];
  const refuse = (key: string, value: string | number, reason: string) =>
    unread.push(`${labels[key] ?? key}: ${value} — ${reason}`);
  const unknown = (key: string, code: number) =>
    refuse(key, `code 0x${code.toString(16)}`, 'not a value this app knows');

  const putCode = (key: string, code: number | undefined, codes: Codes<string>) => {
    if (code === undefined) return;
    const value = codes[code];
    if (value === undefined) unknown(key, code);
    else settings[key] = value;
  };
  const putNumber = (key: string, value: number | undefined) => {
    if (value === undefined) return;
    const scale = FUJI_RANGES[key]!;
    if (onScale(value, scale)) settings[key] = formatSigned(value);
    else refuse(key, formatSigned(value), `not a step from ${scaleText(scale)}`);
  };
  const putStep = (key: string, code: number | undefined, codes: Codes<number>) => {
    if (code === undefined) return;
    const value = codes[code];
    if (value === undefined) unknown(key, code);
    else putNumber(key, value);
  };
  const scaled = (tag: number, unit: number) => {
    const value = first(tag);
    return value === undefined ? undefined : value / unit;
  };

  const saturation = first(TAG.saturation);
  if (saturation !== undefined && isMonochrome(saturation)) {
    putCode('simulation', saturation, MONOCHROME_MODES);
    const [warm, green] = [first(TAG.warmCool), first(TAG.magentaGreen)];
    if (warm !== undefined && green !== undefined)
      settings.monochromeColor = `WC ${formatSigned(warm)} / MG ${formatSigned(green)}`;
  } else {
    putCode('simulation', first(TAG.filmMode), FILM_MODES);
    putStep('color', saturation, COLORS);
  }

  putCode('grainStrength', first(TAG.grainStrength), GRAIN_LEVELS);
  // With the effect off there is no size to speak of.
  if (settings.grainStrength !== 'Off' && first(TAG.grainSize) !== 0)
    putCode('grainSize', first(TAG.grainSize), GRAIN_SIZES);
  putCode('colorChrome', first(TAG.colorChrome), LEVELS);
  putCode('colorChromeFxBlue', first(TAG.colorChromeFxBlue), LEVELS);

  const whiteBalance = first(TAG.whiteBalance);
  const kelvin = first(TAG.colorTemperature);
  if (whiteBalance === KELVIN_CODE && kelvin !== undefined) {
    const value = `${kelvin}K`;
    const misfit = whiteBalanceMisfit(value, FUJI_WHITE_BALANCE_CHOICES);
    if (misfit) refuse('whiteBalance', value, misfit);
    else settings.whiteBalance = value;
  } else putCode('whiteBalance', whiteBalance, WHITE_BALANCES);

  const shift = tags.get(TAG.wbShift);
  if (shift?.length === 2) {
    const [red, blue] = shiftSteps(shift, FUJI_RANGES.wbShiftR!);
    putNumber('wbShiftR', red);
    putNumber('wbShiftB', blue);
  }

  const priority = first(TAG.rangePriority);
  if (priority === 0) {
    // "Auto" is the setting; the other tag holds the strength picked for this one shot. Without it
    // the priority was not at work, so nothing is claimed.
    if (first(TAG.rangePriorityAuto) !== undefined) settings.toneCurve = 'Auto';
  } else if (priority === 1) putCode('toneCurve', first(TAG.rangePriorityFixed), PRIORITIES);
  else if (priority !== undefined) unknown('toneCurve', priority);

  // Likewise for the range: what Auto picked is in another tag and is not the recipe's.
  const range = first(TAG.dynamicRangeSetting);
  if (range === 0) settings.dynamicRange = 'Auto';
  else if (range === 1) putCode('dynamicRange', first(TAG.dynamicRange), RANGES);
  else if (range !== undefined) unknown('dynamicRange', range);

  // Stored upside down: -16 in the file is +1 in the menu.
  putNumber('highlight', scaled(TAG.highlight, -16));
  putNumber('shadow', scaled(TAG.shadow, -16));
  putStep('sharpness', first(TAG.sharpness), SHARPNESS);
  putStep('noiseReduction', first(TAG.noiseReduction), NOISE_REDUCTION);
  putNumber('clarity', scaled(TAG.clarity, 1000));

  return { settings, flags: [], unread };
};
