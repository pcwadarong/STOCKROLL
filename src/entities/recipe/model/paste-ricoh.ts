import { KOREAN_IMAGE_CONTROLS, KOREAN_RICOH_LABELS, KOREAN_RICOH_WORDS } from './paste-korean';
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
  tidy,
  whiteBalanceRest,
  type Words,
  wordsOf,
} from './paste-words';
import { compensationText, readCompensation, takeCompensation } from './ricoh-controls';
import { type RICOH_IMAGE_CONTROLS, RICOH_WHITE_BALANCES } from './systems';
import { whiteBalanceMisfit } from './white-balance';

const IMAGE_CONTROL_ALIASES: Record<(typeof RICOH_IMAGE_CONTROLS)[number], readonly string[]> = {
  Standard: [],
  Vivid: [],
  Monotone: [],
  'Soft Monotone': [],
  'Hard Monotone': [],
  'Hi-Contrast B&W': ['high contrast b&w', 'hi contrast bw', 'high contrast bw'],
  'Negative Film': ['negative'],
  'Positive Film': ['positive'],
  'Cinema (Yellow)': [],
  'Cinema (Green)': [],
  'Cross Processing': ['cross process', 'x process'],
  'Bleach Bypass': [],
  Retro: [],
  'HDR Tone': [],
};
const IMAGE_CONTROLS = wordsOf(IMAGE_CONTROL_ALIASES, KOREAN_IMAGE_CONTROLS);

const WHITE_BALANCE_ALIASES: Record<(typeof RICOH_WHITE_BALANCES)[number], readonly string[]> = {
  'Auto White Balance': ['auto', 'awb', 'auto wb', 'auto (awb)'],
  'Multi Auto White Balance': ['multi auto', 'multi awb', 'multi auto wb'],
  'Auto WB (Warmth Pri.)': ['auto warmth priority', 'warmth priority', 'auto wb warmth priority'],
  'Auto WB (White Pri.)': ['auto white priority', 'white priority', 'auto wb white priority'],
  Daylight: [],
  Shade: [],
  Cloudy: [],
  'Fl. - Daylight Color': ['fluorescent daylight color'],
  'Fl. - Daylight White': ['fluorescent daylight white'],
  'Fl. - Cool White': ['fluorescent cool white'],
  'Fl. - Warm White': ['fluorescent warm white'],
  Tungsten: ['incandescent'],
  CTE: [],
  'Manual White Balance': ['manual', 'manual wb'],
  'Custom 1': [],
  'Custom 2': [],
  'Custom 3': [],
};
const WHITE_BALANCES = wordsOf(WHITE_BALANCE_ALIASES, KOREAN_RICOH_WORDS.whiteBalance);

const ON_OFF = wordsOf({ On: [], Off: ['none', 'no'] }, KOREAN_RICOH_WORDS.switch);
const AUTO_ON_OFF = wordsOf(
  { Auto: [], On: [], Off: [] },
  KOREAN_RICOH_WORDS.switch,
  KOREAN_RICOH_WORDS.auto,
);
const LEVELS = wordsOf(
  { Auto: [], Low: [], Medium: ['med', 'mid'], High: [], Off: [], Custom: [] },
  { Off: KOREAN_RICOH_WORDS.switch.Off },
  KOREAN_RICOH_WORDS.auto,
  KOREAN_RICOH_WORDS.level,
);
// Ricoh itself names the three steps Weak, Medium and Strong (GR III firmware 1.20 notes).
const GRAIN = wordsOf(
  { Off: ['none', 'no'], '1': ['weak'], '2': ['medium'], '3': ['strong'] },
  { Off: KOREAN_RICOH_WORDS.switch.Off },
  KOREAN_RICOH_WORDS.grain,
);
const GRAIN_SIZES = wordsOf({ '1': [], '2': [], '3': [] });

const AXES = 'A/B and which is G/M';

/** Takes the A–B and G–M steps out of a value and returns what is left of it. */
const takeSteps = (value: string, put: Put, refuse: Refuse) => {
  const { found, rest, twice } = takeCompensation(value);
  if (twice) refuse(`WB compensation: ${tidy(value)}`, 'one axis is given twice');
  else if (found.x !== undefined || found.y !== undefined)
    put('wbCompensation', compensationText(found));
  return rest;
};

const number = (key: string, ...labels: readonly string[]): Reader => ({
  labels: [...labels, ...KOREAN_RICOH_LABELS[key as keyof typeof KOREAN_RICOH_LABELS]],
  free: true,
  read: raw(key),
});

const choice = (key: string, words: Words, ...labels: readonly string[]): Reader => ({
  labels: [...labels, ...KOREAN_RICOH_LABELS[key as keyof typeof KOREAN_RICOH_LABELS]],
  read: picked([key, words]),
});

// A minus sign or a decimal. The dash in "2-3" stands between two steps and is neither.
const NOT_A_STEP = /(?:^|[^\d\s])\s*-\s*\d|\d[.,]\d/;

/** A grain step. `picked` sees words only, so "-2" and "1.5" would pass as steps 2 and 1. */
const grain = (key: string, words: Words, ...labels: readonly string[]): Reader => {
  const reader = choice(key, words, ...labels);
  return {
    ...reader,
    read: (value, put, refuse) =>
      NOT_A_STEP.test(tidy(value)) ? put(key, tidy(value)) : reader.read(value, put, refuse),
  };
};

const READERS: readonly Reader[] = [
  {
    // GR III recipes write "Effect", GR IV ones "Image Control Effect".
    labels: ['image control', 'image control effect', 'effect', ...KOREAN_RICOH_LABELS.simulation],
    opens: text => lookUpOpening(text, IMAGE_CONTROLS) !== undefined,
    read: (value, put) => {
      const found = lookUp(value, IMAGE_CONTROLS);
      if (found) return put('simulation', found.value, found.guessed ? tidy(value) : undefined);
      const opening = lookUpOpening(value, IMAGE_CONTROLS);
      if (!opening) return undefined;
      put('simulation', opening.value);
      return opening.rest;
    },
  },
  {
    // GR IV recipes write "Grain Size/Intensity: 2 / 3".
    labels: ['grain size/intensity', 'grain size/strength'],
    read: (value, put) => {
      const steps = value.match(/^\D*(\d+)\D+(\d+)\D*$/);
      if (!steps || NOT_A_STEP.test(tidy(value))) return;
      put('grainSize', steps[1]!);
      put('grainEffect', steps[2]!);
    },
  },
  grain('grainSize', GRAIN_SIZES, 'grain size'),
  grain('grainEffect', GRAIN, 'grain effect', 'grain intensity', 'grain strength', 'grain'),
  number('toning', 'toning'),
  number('filterEffect', 'filter effect', 'filter'),
  number('hdrToneLevel', 'hdr tone level', 'hdr tone'),
  number('colorTone', 'color tone', 'colour tone'),
  {
    labels: [
      'wb compensation',
      'white balance compensation',
      'wb shift',
      'white balance shift',
      'wb fine adjustment',
      'wb fine tuning',
      ...KOREAN_RICOH_LABELS.wbCompensation,
    ],
    opens: text => /^\s*[abgm]\s*(?:[:=]\s*)?(?:[+-]\s*)?\d/i.test(text),
    read: (value, put, refuse) => {
      const rest = tidy(takeSteps(value, put, refuse));
      if (rest !== tidy(value)) return rest;
      if (/\d/.test(rest)) refuse(`WB compensation: ${rest}`, `not clear which is ${AXES}`);
      return undefined;
    },
  },
  {
    labels: ['white balance', 'wb', ...KOREAN_RICOH_LABELS.whiteBalance],
    free: true,
    opens: text => {
      const { found, rest } = takeCompensation(text);
      const left = tidy(rest);
      return (
        (!left && (found.x !== undefined || found.y !== undefined)) ||
        /^(?:ct|kelvin|k)\s*\d{4}/i.test(left) ||
        lookUp(left, WHITE_BALANCES)?.guessed === false
      );
    },
    read: (value, put, refuse) =>
      whiteBalanceRest(WHITE_BALANCES, AXES)(takeSteps(value, put, refuse), put, refuse),
  },
  number('saturation', 'saturation', 'color', 'colour'),
  number('hue', 'hue'),
  number('highLowKey', 'high/low key', 'high/low key adjustment', 'key'),
  number(
    'contrastHighlight',
    'contrast (highlight)',
    'contrast (highlights)',
    'contrast highlight',
    'highlight contrast',
  ),
  number(
    'contrastShadow',
    'contrast (shadow)',
    'contrast (shadows)',
    'contrast shadow',
    'shadow contrast',
  ),
  number('contrast', 'contrast'),
  number('sharpness', 'sharpness', 'sharp'),
  number('shading', 'shading', 'vignetting'),
  number('clarity', 'clarity'),
  choice('highlightCorrection', AUTO_ON_OFF, 'highlight correction'),
  choice('shadowCorrection', LEVELS, 'shadow correction'),
  choice(
    'peripheralCorrection',
    ON_OFF,
    'peripheral illumination correction',
    'peripheral illumin. corr.',
    'peripheral correction',
  ),
  choice(
    'noiseReduction',
    LEVELS,
    'high-iso noise reduction',
    'high iso nr',
    'iso nr',
    'noise reduction',
    'nr',
  ),
  number(
    'exposureCompensation',
    'exposure compensation',
    'exp. comp',
    'exp comp',
    'exposure',
    'exp',
    'ev',
  ),
  { labels: ['user mode'], free: true, read: raw('customSlot') },
];

const bare = (text: string): readonly BareFind[] => {
  const line = tidy(text);
  const steps = takeCompensation(line);
  // One letter and a number alone ("A4", "G9") could be anything.
  if (
    steps.found.x !== undefined &&
    steps.found.y !== undefined &&
    readCompensation(line).kind === 'value'
  )
    return [{ key: 'wbCompensation', value: compensationText(steps.found), guessed: false }];
  const common = bareCommon(line, WHITE_BALANCES);
  if (common.length > 0) return common;
  const found = lookUp(line, IMAGE_CONTROLS);
  // Image Control names are plain words ("Standard"), so a near miss is not taken for one.
  return found && !found.guessed ? [{ key: 'simulation', ...found }] : [];
};

/** How Ricoh GR recipes are written, in English and Korean. */
export const RICOH_PASTE: PasteSpec = {
  readers: READERS,
  parts: ['a', 'b', 'g', 'm'],
  openers: [
    ...['on', 'off', 'auto', 'low', 'medium', 'high', 'custom', 'weak', 'strong'],
    ...Object.values(KOREAN_RICOH_WORDS.switch).flat(),
    ...Object.values(KOREAN_RICOH_WORDS.level).flat(),
    ...Object.values(KOREAN_RICOH_WORDS.auto).flat(),
  ],
  bare,
  misfit: (key, value) => {
    if (key === 'whiteBalance') return whiteBalanceMisfit(value, RICOH_WHITE_BALANCES);
    if (key === 'wbCompensation' && readCompensation(value).kind === 'other')
      return 'outside 14 steps either way';
    return undefined;
  },
  // GR IV recipes say "Grain: On" and give the steps on the next line.
  moot: [{ line: /^grain(?: effect)?\s*:?\s*on$/i, key: 'grainEffect', except: 'Off' }],
};
