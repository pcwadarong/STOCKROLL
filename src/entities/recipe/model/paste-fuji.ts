import { FUJI_CUSTOM_WHITE_BALANCES, FUJI_WHITE_BALANCE_CHOICES } from './fuji-controls';
import { KOREAN_LABELS, KOREAN_SIMULATIONS, KOREAN_WORDS } from './paste-korean';
import {
  bareCommon,
  type BareFind,
  lookUp,
  lookUpOpening,
  type PasteSpec,
  picked,
  type Put,
  raw,
  type Reader,
  type Refuse,
  squash,
  tidy,
  whiteBalanceRest,
  wordsOf,
} from './paste-words';
import type { FUJI_SIMULATIONS, FUJI_WHITE_BALANCES } from './systems';
import { whiteBalanceMisfit } from './white-balance';

// Spellings recipes use for each film simulation.
const SIMULATION_ALIASES: Record<(typeof FUJI_SIMULATIONS)[number], readonly string[]> = {
  'PROVIA / Standard': ['provia', 'provia standard', 'standard'],
  'Velvia / Vivid': ['velvia', 'velvia vivid', 'vivid'],
  'ASTIA / Soft': ['astia', 'astia soft', 'soft'],
  'Classic Chrome': [],
  'REALA ACE': ['reala'],
  'PRO Neg. Hi': ['pro negative hi', 'pro neg h'],
  'PRO Neg. Std': ['pro neg standard', 'pro negative std', 'pro negative standard'],
  'Classic Neg.': ['classic negative'],
  'Nostalgic Neg.': ['nostalgic negative'],
  'ETERNA / Cinema': ['eterna', 'eterna cinema'],
  'ETERNA Bleach Bypass': ['bleach bypass'],
  ACROS: [],
  'ACROS + Ye': ['acros yellow', 'acros ye filter'],
  'ACROS + R': ['acros red', 'acros r filter'],
  'ACROS + G': ['acros green', 'acros g filter'],
  Monochrome: [],
  Sepia: [],
};

const SIMULATIONS = wordsOf(SIMULATION_ALIASES, KOREAN_SIMULATIONS);
const LEVELS = wordsOf(
  { Off: ['none', 'no', 'disabled'], Weak: [], Strong: [] },
  KOREAN_WORDS.level,
);
const SIZES = wordsOf({ Small: [], Large: [] }, KOREAN_WORDS.size);
// Other words people use for the same steps. The camera does not say "Low", so reading it as
// Weak is a guess and is flagged as one.
const LEVELS_ALIKE = wordsOf({ Weak: ['low', 'mild', 'light'], Strong: ['high', 'heavy'] });
const SIZES_ALIKE = wordsOf({ Small: ['fine'], Large: ['big', 'coarse', 'rough'] });
// A dynamic range written on a line of its own has to say "DR": a bare "400" could be anything.
const BARE_RANGES = wordsOf({ DR100: [], DR200: [], DR400: [], Auto: ['dr auto'] });
const RANGES = wordsOf(
  {
    DR100: ['100'],
    DR200: ['200'],
    DR400: ['400'],
    Auto: ['dr auto', ...KOREAN_WORDS.whiteBalance.Auto],
  },
  // Under its label, "400%" and "DR 400" are plainly the same setting.
);
// White balance presets as Fujifilm's manuals list them. Only used to tidy and to catch
// misspellings: a value that is none of these stays as written.
const WHITE_BALANCE_ALIASES: Record<(typeof FUJI_WHITE_BALANCES)[number], readonly string[]> = {
  Auto: ['awb', 'auto wb'],
  'Auto White Priority': ['white priority', 'auto white'],
  'Auto Ambience Priority': ['ambience priority', 'auto ambience'],
  Daylight: ['sunlight', 'direct sunlight'],
  Shade: [],
  'Fluorescent 1': ['fluorescent light 1'],
  'Fluorescent 2': ['fluorescent light 2'],
  'Fluorescent 3': ['fluorescent light 3'],
  Incandescent: ['tungsten'],
  Underwater: [],
};
const WHITE_BALANCES = wordsOf(
  WHITE_BALANCE_ALIASES,
  Object.fromEntries(FUJI_CUSTOM_WHITE_BALANCES.map(name => [name, []])),
  KOREAN_WORDS.whiteBalance,
);

/**
 * Finds the film simulation a piece of text names, by its usual spellings.
 * @param value text such as "Classic Negative" or "CLASSIC Neg."
 * @returns the simulation as the form lists it, or undefined when the text names none exactly
 */
export const matchSimulation = (value: string) => SIMULATIONS.get(squash(value));

// "R+3", "r3", "R: +3", "+3 Red", "Red +3". A bare number is not taken for a shift.
// Each run of spaces can match one way only, so a long one does not slow the search down.
const STEP = '(?<![\\d.,])((?:[+-]\\s*)?\\d{1,2})(?!\\d|[.,]\\d)';
const RED_NAMES = ['red', 'r', ...KOREAN_WORDS.red];
const BLUE_NAMES = ['blue', 'b', ...KOREAN_WORDS.blue];
const COLOR = `(${[...RED_NAMES, ...BLUE_NAMES].join('|')})`;
const COLOR_FIRST = new RegExp(`(?<![a-z])${COLOR}\\s*(?:[:=]\\s*)?${STEP}`, 'gi');
const STEP_FIRST = new RegExp(`${STEP}\\s*${COLOR}(?![a-z])`, 'gi');

/**
 * Pulls the R and B shift out of a value and returns what is left of it. Which side the colors
 * are on is told by the first one, so "B-5 R+4" is not read as "-5 R".
 */
const takeShift = (value: string, put: Put) => {
  const at = (pattern: RegExp) => [...value.matchAll(pattern)][0]?.index ?? Infinity;
  const colorFirst = at(COLOR_FIRST) < at(STEP_FIRST);
  return value.replace(
    colorFirst ? COLOR_FIRST : STEP_FIRST,
    (_whole, one: string, two: string) => {
      const [color, step] = colorFirst ? [one, two] : [two, one];
      const red = (RED_NAMES as readonly string[]).includes(color.toLowerCase());
      put(red ? 'wbShiftR' : 'wbShiftB', step.replace(/\s+/g, ''));
      return ' ';
    },
  );
};

/** Reads a whole text as a shift, or gives nothing when it holds anything else. */
const bareShift = (text: string): BareFind[] => {
  const finds: BareFind[] = [];
  const rest = takeShift(text, (key, value) => finds.push({ key, value, guessed: false }));
  return tidy(rest.replace(/[&/]/g, ' ')) ? [] : finds;
};

/** Tells whether text opens with a shift: "r+3 b-5", "+3 Red". */
const readsAsShift = (text: string) =>
  new RegExp(`^[\\s,]*(?:${COLOR}\\s*(?:[:=]\\s*)?${STEP}|${STEP}\\s*${COLOR}(?![a-z]))`, 'i').test(
    text,
  );

/** Tells whether text opens with a listed setting, a shift, or a temperature by its name. */
const opensWhiteBalance = (text: string) =>
  readsAsShift(text) ||
  /^\s*(?:ct|kelvin|k)\s*\d{4}/i.test(text) ||
  // The setting may be followed by its shift only; "auto-focus" and prose are not one.
  lookUp(tidy(takeShift(text, () => {})), WHITE_BALANCES)?.guessed === false;

const readAxis = (axis: string, key: string, value: string, put: Put, refuse: Refuse) => {
  const text = `${axis}${value}`;
  const rest = takeShift(text, put);
  if (rest === text) return raw(key)(value, put, refuse);
  return tidy(rest);
};

/** Reads "H-1 S+2" into highlight and shadow; tells whether either was there. */
const readTones = (value: string, put: Put) => {
  const of = (letter: string) =>
    value.match(new RegExp(`(?<![a-z])${letter}\\s*[:=]?\\s*([+-]?\\d+(?:\\.\\d+)?)`, 'i'))?.[1];
  const [highlight, shadow] = [of('h'), of('s')];
  if (highlight) put('highlight', highlight);
  if (shadow) put('shadow', shadow);
  return Boolean(highlight || shadow);
};

const FUJI_READERS: readonly Reader[] = [
  {
    labels: [
      'film simulation',
      'film sim',
      'simulation',
      'film',
      'sim',
      ...KOREAN_LABELS.simulation,
    ],
    opens: text => lookUpOpening(text, SIMULATIONS) !== undefined,
    read: (value, put) => {
      const found = lookUp(value, SIMULATIONS);
      if (found) return put('simulation', found.value, found.guessed ? tidy(value) : undefined);
      // "Classic Chrome (base look)": the name may be followed by a remark, which is handed back.
      const opening = lookUpOpening(value, SIMULATIONS);
      if (!opening) return undefined;
      put('simulation', opening.value);
      return opening.rest;
    },
  },
  {
    labels: ['grain effect', 'grain', ...KOREAN_LABELS.grain],
    read: picked(['grainStrength', LEVELS, LEVELS_ALIKE], ['grainSize', SIZES, SIZES_ALIKE]),
  },
  {
    labels: ['grain size', 'grain roughness', ...KOREAN_LABELS.grainSize],
    read: picked(['grainSize', SIZES, SIZES_ALIKE]),
  },
  {
    labels: [
      'color chrome fx blue',
      'color chrome effect blue',
      'color chrome blue',
      'cc fx blue',
      'cc blue',
      'ccfx blue',
      'ccfx',
      'fx blue',
      ...KOREAN_LABELS.colorChromeFxBlue,
    ],
    read: picked(['colorChromeFxBlue', LEVELS, LEVELS_ALIKE]),
  },
  {
    labels: [
      'color chrome effect',
      'color chrome',
      'cc effect',
      'cce',
      'cc',
      ...KOREAN_LABELS.colorChrome,
    ],
    read: picked(['colorChrome', LEVELS, LEVELS_ALIKE]),
  },
  {
    labels: ['white balance', 'wb', ...KOREAN_LABELS.whiteBalance],
    free: true,
    opens: opensWhiteBalance,
    read: (value, put, refuse) =>
      whiteBalanceRest(WHITE_BALANCES, 'R and which is B')(takeShift(value, put), put, refuse),
  },
  // The name ends in the axis, so the value is read with it: "WB shift R+3 B-5" gives both.
  {
    labels: ['wb shift red', 'wb shift r'],
    free: true,
    read: (value, put, refuse) => readAxis('R', 'wbShiftR', value, put, refuse),
  },
  {
    labels: ['wb shift blue', 'wb shift b'],
    free: true,
    read: (value, put, refuse) => readAxis('B', 'wbShiftB', value, put, refuse),
  },
  {
    labels: ['wb shift', 'white balance shift', ...KOREAN_LABELS.wbShift],
    opens: text => readsAsShift(text),
    read: (value, put, refuse) => {
      const rest = tidy(takeShift(value, put));
      if (rest !== tidy(value)) return rest;
      if (/\d/.test(rest)) refuse(`WB shift: ${rest}`, 'not clear which is R and which is B');
      return undefined;
    },
  },
  {
    labels: ['dynamic range', ...KOREAN_LABELS.dynamicRange],
    read: (value, put, refuse) => {
      const found = lookUp(value, RANGES);
      // Anything else ("DR-P weak", a note) is kept as written rather than forced into a range.
      if (found) put('dynamicRange', found.value, found.guessed ? tidy(value) : undefined);
      else raw('dynamicRange')(value, put, refuse);
    },
  },
  {
    // The abbreviation, as in "DR: 400" or "DR400". Unlike the full name it takes nothing but a
    // range: "DR-P" and the like are other settings.
    labels: ['dr'],
    read: (value, put) => {
      // "DR-P Auto" is D-Range Priority, which is not a range.
      if (/^\s*-\s*p(?![a-z])/i.test(value)) return;
      const written = `DR${tidy(value)}`;
      const found = lookUp(value, RANGES) ?? lookUp(written, BARE_RANGES);
      if (found) put('dynamicRange', found.value, found.guessed ? written : undefined);
    },
  },
  {
    // "Tone: H-1 S+2". Anything else after the bare word is not a setting.
    labels: ['tone'],
    read: (value, put) => void readTones(value, put),
  },
  {
    labels: ['d range priority', 'd-range priority', 'tone curve', ...KOREAN_LABELS.toneCurve],
    free: true,
    opens: text => /^\s*[hs]\s*[+-]?\d/i.test(text),
    read: (value, put, refuse) => {
      // "Tone curve: H-1 S+2" is the older menu's way of writing highlight and shadow.
      if (!readTones(value, put)) raw('toneCurve')(value, put, refuse);
    },
  },
  {
    labels: ['highlight tone', 'highlights', 'highlight', 'hl', ...KOREAN_LABELS.highlight],
    free: true,
    read: raw('highlight'),
  },
  {
    labels: ['shadow tone', 'shadows', 'shadow', 'sh', ...KOREAN_LABELS.shadow],
    free: true,
    read: raw('shadow'),
  },
  {
    labels: ['monochromatic color', ...KOREAN_LABELS.monochromeColor],
    free: true,
    read: raw('monochromeColor'),
  },
  { labels: ['color', 'colour', ...KOREAN_LABELS.color], free: true, read: raw('color') },
  {
    labels: ['sharpness', 'sharpening', 'sharp', ...KOREAN_LABELS.sharpness],
    free: true,
    read: raw('sharpness'),
  },
  {
    labels: [
      'high iso nr',
      'iso nr',
      'high iso noise reduction',
      'noise reduction',
      'nr',
      'noise',
      ...KOREAN_LABELS.noiseReduction,
    ],
    free: true,
    read: raw('noiseReduction'),
  },
  { labels: ['clarity', ...KOREAN_LABELS.clarity], free: true, read: raw('clarity') },
  {
    labels: [
      'exposure compensation',
      'exp. comp',
      'exp comp',
      'exposure',
      'exp',
      'ev',
      ...KOREAN_LABELS.exposureCompensation,
    ],
    free: true,
    read: raw('exposureCompensation'),
  },
  { labels: ['custom slot', 'custom setting'], free: true, read: raw('customSlot') },
];

/** Longest a line of its own may be and still be guessed at; anything longer is prose. */
const BARE_GUESS_LENGTH = 24;
const BARE_TONES = /^h\s*[:=]?\s*[+-]?\d+(?:\.\d+)?[\s,/]*s\s*[:=]?\s*[+-]?\d+(?:\.\d+)?$/i;

const bare = (text: string): readonly BareFind[] => {
  const line = tidy(text);
  // A single unsigned "R5" is a camera, not a shift.
  const shift = /[+-]/.test(line) ? bareShift(line) : [];
  if (shift.length > 0) return shift;
  if (BARE_TONES.test(line)) {
    const finds: BareFind[] = [];
    readTones(line, (key, value) => finds.push({ key, value, guessed: false }));
    return finds;
  }
  const common = bareCommon(line, WHITE_BALANCES);
  if (common.length > 0) return common;
  // Recipes often give the simulation and the dynamic range on lines of their own.
  const candidates = [
    { key: 'simulation', found: lookUp(line, SIMULATIONS) },
    { key: 'dynamicRange', found: lookUp(line, BARE_RANGES) },
  ].flatMap(({ key, found }) => (found ? [{ key, ...found }] : []));
  const stated = candidates.find(candidate => !candidate.guessed);
  if (stated) return [stated];
  return line.length <= BARE_GUESS_LENGTH && candidates.length === 1 ? candidates : [];
};

/** How Fujifilm recipes are written, in English and Korean. */
export const FUJI_PASTE: PasteSpec = {
  readers: FUJI_READERS,
  parts: [...RED_NAMES, ...BLUE_NAMES, 'h', 's'],
  openers: [
    ...['off', 'weak', 'strong', 'small', 'large', 'auto', 'dr'],
    ...Object.values(KOREAN_WORDS.level).flat(),
    ...Object.values(KOREAN_WORDS.size).flat(),
  ],
  bare,
  misfit: (key, value) =>
    key === 'whiteBalance' ? whiteBalanceMisfit(value, FUJI_WHITE_BALANCE_CHOICES) : undefined,
};
