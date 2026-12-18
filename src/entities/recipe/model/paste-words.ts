import { closestEntry } from '@/shared/lib/closest-match';

/** Stores a value. `guessedFrom` is the pasted text when the value was guessed from a misspelling. */
export type Put = (key: string, value: string, guessedFrom?: string) => void;

/** Hands a value back to the user with the reason it was not filled in. */
export type Refuse = (value: string, why: string) => void;

/** Reads a value into fields. May return a part of it that it had no use for, to be reported. */
export type Sink = (value: string, put: Put, refuse: Refuse) => string | void;

/** A setting's names in pasted text, and how its value is read. */
export type Reader = {
  labels: readonly string[];
  read: Sink;
  /**
   * The value is free text, so anything after the name would be taken. Without a colon such a
   * name counts only when what follows looks like a value — "Noise -4", not "Noise is fine".
   */
  free?: boolean;
  /** Tells whether text is this setting's value, for values that do not open like most do. */
  opens?: (text: string) => boolean;
};

/** A setting recognized on a line that names none: "Classic Chrome", "R+3 B-5". */
export type BareFind = { key: string; value: string; guessed: boolean };

/** How one camera system's recipes are written. */
export type PasteSpec = {
  readers: readonly Reader[];
  /** One-letter and color names that belong inside a value, as in "R: +3". */
  parts: readonly string[];
  /** Words that open a value, beside numbers. */
  openers: readonly string[];
  /** Settings a line (or the start of one) gives without naming them. */
  bare: (text: string) => readonly BareFind[];
  /** Tells why the form could not hold a value, or nothing when it can. */
  misfit: (key: string, value: string) => string | undefined;
  /**
   * Lines that only announce another setting: left out of the report once that one is read,
   * unless its value says something else than the line did.
   */
  moot?: readonly { line: RegExp; key: string; except: string }[];
};

// Hangul syllables, written as escapes so Korean stays in `paste-korean.ts` alone.
export const HANGUL = '\\uac00-\\ud7a3';
const NOT_WORD = new RegExp(`[^a-z0-9${HANGUL}]+`, 'gi');
const NOT_WORD_ONLY = new RegExp(`^[^a-z0-9${HANGUL}]*$`, 'i');

/**
 * Reduces text to its letters and digits, so spacing, case and punctuation do not matter.
 * @param value text to reduce
 * @returns lower-case letters, digits and Hangul only
 */
export const squash = (value: string) => value.toLowerCase().replace(NOT_WORD, '');

/**
 * Trims separators a value picks up from the text around it.
 * @param value text cut out of a line
 * @returns the text without leading or trailing separators
 */
export const tidy = (value: string) =>
  value
    .replace(/^[\s:=,;|·/&]+/, '')
    .replace(/[\s,;|·/&]+$/, '')
    .trim();

/**
 * Writes a number the plain way: "+ 3" as "+3", "-1,5" as "-1.5". Only the notation changes;
 * anything that is not wholly a number comes back untouched.
 */
const plainNumber = (text: string) =>
  /^[+-]?\s*\d+([.,]\d+)?$/.test(text) ? text.replace(/\s+/g, '').replace(',', '.') : text;

/**
 * Reads a value into a field as written, apart from the notation of a number.
 * @param key field to fill
 * @returns the reader
 */
export const raw =
  (key: string): Sink =>
  (value, put) => {
    const text = plainNumber(tidy(value));
    if (text) put(key, text);
  };

/** Known spellings, squashed, each pointing at the value the form uses. */
export type Words = ReadonlyMap<string, string>;

/**
 * Builds a list of known spellings.
 * @param lists values, each with other ways of writing it
 * @returns the lookup, in which every value also stands for itself
 */
export const wordsOf = (...lists: Readonly<Record<string, readonly string[]>>[]): Words =>
  new Map(
    lists.flatMap(list =>
      Object.entries(list).flatMap(([value, spellings]) =>
        [value, ...spellings].map(spelling => [squash(spelling), value] as const),
      ),
    ),
  );

/** A value found among known spellings. */
export type Found = { value: string; guessed: boolean };

/**
 * Looks text up among known spellings: exactly first, then as a misspelling. Only Latin text is
 * guessed at — edit distance means little across Hangul syllables.
 * @param text text to look up
 * @param words known spellings
 * @returns the value it stands for and whether that was a guess, or undefined
 */
export const lookUp = (text: string, words: Words): Found | undefined => {
  const key = squash(text);
  const exact = words.get(key);
  if (exact) return { value: exact, guessed: false };
  if (!/^[a-z0-9]+$/.test(key)) return undefined;
  const near = closestEntry(
    key,
    [...words].filter(([spelling]) => /^[a-z0-9]+$/.test(spelling)),
  );
  return near ? { value: near, guessed: true } : undefined;
};

/**
 * Takes the longest opening of a text that is a known spelling, as in "Classic Chrome (base look)".
 * @param text text that may start with a known word
 * @param words known spellings
 * @returns the value and what follows it, or undefined when no opening is known
 */
export const lookUpOpening = (text: string, words: Words) => {
  const parts = tidy(text).split(/\s+/);
  for (let count = parts.length; count > 0; count--) {
    const value = words.get(squash(parts.slice(0, count).join(' ')));
    if (value) return { value, rest: parts.slice(count).join(' ') };
  }
  return undefined;
};

/**
 * Finds a known word among the words of a value. A word spelled right wins; then a word that
 * means the same in other terms ("Low" for Weak), which counts as a guess; then a misspelling.
 */
const findWord = (value: string, words: Words, alike?: Words) => {
  const tokens = value.split(NOT_WORD).filter(Boolean);
  const found = tokens.map(token => ({ token, ...lookUp(token, words) }));
  const similar = tokens.flatMap(token => {
    const meaning = alike?.get(squash(token));
    return meaning ? [{ token, value: meaning, guessed: true }] : [];
  });
  return (
    found.find(item => item.value && !item.guessed) ??
    similar[0] ??
    found.find(item => item.value !== undefined)
  );
};

/**
 * Reads a value into fields that are each picked from a short list, and hands back the words it
 * had no use for — "Strong, Tiny" fills the strength and reports "Tiny", instead of the size the
 * form cannot hold being dropped without a word.
 * @param fields each field with its words, and words that mean the same in other terms
 * @returns the reader
 */
export const picked =
  (...fields: readonly (readonly [key: string, words: Words, alike?: Words])[]): Sink =>
  (value, put) => {
    const used = fields.flatMap(([key, words, alike]) => {
      const found = findWord(value, words, alike);
      if (!found?.value) return [];
      put(key, found.value, found.guessed ? found.token : undefined);
      return [found.token];
    });
    // Nothing recognized: the caller reports the whole setting, name included.
    if (used.length === 0) return undefined;
    // Only the used words come out; the rest stays as written, signs included ("Colr +2").
    const rest = used.reduce(
      (text, token) =>
        text.replace(new RegExp(`(?<![a-z0-9${HANGUL}])${token}(?![a-z0-9${HANGUL}])`, 'i'), ' '),
      value,
    );
    const left = tidy(
      rest
        .replace(/\(\s*\)|\[\s*\]/g, ' ')
        .replace(/(?:\s*[,;|·/&])+\s*(?=[,;|·/&]|$)/g, '')
        .replace(/\s+/g, ' '),
    );
    // Punctuation alone ("Strong." leaves ".") is nothing left over.
    return NOT_WORD_ONLY.test(left) ? '' : left;
  };

// Signed steps at the end of a white balance, with nothing to say which axis each is.
const LOOSE_STEPS = /(?:[\s,;/]*[+-]\s*\d+)+$/;
const KELVIN_TEXT = /^(?:(?:ct|kelvin|k|colou?r temp(?:erature)?)[\s:=]*)?(\d{4,5})\s*k?$/i;

/**
 * Reads a white balance once its shift has been taken out: a listed setting, or a color
 * temperature ("5600K", "CT 5600K", or just 5600 — nothing else has four digits here).
 * @param words the settings the camera lists, with their spellings
 * @param axes names of the two shift directions, for a shift that does not say which is which
 * @returns the reader
 */
export const whiteBalanceRest =
  (words: Words, axes: string): Sink =>
  (value, put, refuse) => {
    const steps = value.match(LOOSE_STEPS)?.[0] ?? '';
    const text = tidy(steps ? value.slice(0, -steps.length) : value);
    if (steps) refuse(`WB shift: ${tidy(steps)}`, `not clear which is ${axes}`);
    if (!text) return undefined;
    const kelvin = text.match(KELVIN_TEXT);
    if (kelvin) return put('whiteBalance', `${kelvin[1]}K`);
    const found = lookUp(text, words);
    if (found) return put('whiteBalance', found.value, found.guessed ? text : undefined);
    const opening = lookUpOpening(text, words);
    if (!opening) return raw('whiteBalance')(text, put, refuse);
    put('whiteBalance', opening.value);
    return opening.rest;
  };

const BARE_KELVIN = /^\d{4,5}\s*k$/i;
const BARE_EXPOSURE = /^([+-]\s*\d+(?:[./]\d+)?)\s*ev$/i;

/**
 * Reads the settings any system's recipe may give without a name: "5600K", "auto WB", "+1/3 EV".
 * @param text a whole line, or the part of one before its first named setting
 * @param whiteBalances the settings the camera lists, with their spellings
 * @returns what it gives; empty when it is something else
 */
export const bareCommon = (text: string, whiteBalances: Words): BareFind[] => {
  const line = tidy(text);
  const stated = (key: string, value: string) => [{ key, value, guessed: false }];
  if (BARE_KELVIN.test(line)) return stated('whiteBalance', `${Number.parseInt(line, 10)}K`);
  const exposure = line.match(BARE_EXPOSURE);
  if (exposure) return stated('exposureCompensation', exposure[1]!.replace(/\s+/g, ''));
  // A preset alone may be a recipe's name ("Daylight"), so it has to say that it is one.
  const preset = /\swb$/i.test(line) ? whiteBalances.get(squash(line.slice(0, -3))) : undefined;
  return preset ? stated('whiteBalance', preset) : [];
};
