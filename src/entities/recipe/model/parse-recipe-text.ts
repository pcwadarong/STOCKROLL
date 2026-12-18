import { closestEntry, editDistance } from '@/shared/lib/closest-match';
import { isPlainNumber, readOption, readScale, scaleText } from '@/shared/lib/field-value';

import { FUJI_PASTE } from './paste-fuji';
import { KOREAN_PARTICLES } from './paste-korean';
import { RICOH_PASTE } from './paste-ricoh';
import { HANGUL, type PasteSpec, type Put, raw, type Reader, squash, tidy } from './paste-words';
import type { RecipeSettings } from './recipe';
import { type RecipeSystem, SYSTEMS, writtenLabels } from './systems';

/**
 * Something about a filled-in field that needs a second look. Flags are always reported, so
 * nothing guessed or doubtful is saved unseen.
 */
export type PasteFlag = {
  /** Field the flag is about. */
  key: string;
  /**
   * `value`: the value was a misspelling and the nearest known word was filled in.
   * `label`: the setting's name was misspelled; the value itself is as written.
   * `repeat`: the text gave this setting again with another value; the first was kept.
   */
  kind: 'value' | 'label' | 'repeat';
  /** The pasted text the flag is about: the misspelling, or the other value given. */
  from: string;
  /** What is in the field. */
  to: string;
};

/** What a pasted recipe text yielded. */
export type ParsedRecipeText = {
  /** Settings found in the text, keyed like the system's fields. Nothing is filled in beyond it. */
  settings: RecipeSettings;
  /** What the user should check among them, in the order the fields were filled. */
  flags: PasteFlag[];
  /**
   * Lines that named no known setting, and values the form could not hold (with the reason), so
   * the user can see what was left out.
   */
  unread: string[];
};

const LETTER = `a-z${HANGUL}`;

// Other systems are read by their own field labels only: "Saturation: +2" lands in Saturation.
// The labels are the ones `recipeLines` writes, so two fields never answer to the same name.
const genericReaders = (system: RecipeSystem): Reader[] =>
  Object.entries(writtenLabels(system)).map(([key, label]) => ({
    labels: [label.toLowerCase()],
    read: raw(key),
  }));

/** Systems whose form picks values from the camera's menu, and how their recipes are written. */
const SPECS: Partial<Record<RecipeSystem, PasteSpec>> = {
  fujifilm: FUJI_PASTE,
  ricoh: RICOH_PASTE,
};

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const buildMatcher = (readers: readonly Reader[]) => {
  const byLabel = new Map(
    readers.flatMap(reader => reader.labels.map(label => [squash(label), reader] as const)),
  );
  // Longest first, so "Color Chrome FX Blue" is not read as "Color".
  const alternatives = readers
    .flatMap(reader => reader.labels)
    .sort((a, b) => b.length - a.length)
    // Pasted dashes are flattened to hyphens before matching, so a label's own dash is too.
    .map(label => escape(label).replace(/[\s\-–—]+/g, '[\\s-]*'));
  // A Korean label may be followed by a particle, so only Latin letters end a match early.
  const pattern = new RegExp(`(?<![${LETTER}])(?:${alternatives.join('|')})(?![a-z])`, 'gi');
  return { byLabel, pattern };
};

// A run of words followed by a colon: what a setting's name looks like, known or not.
const NAMED_PART = new RegExp(`(^|\\s)([${LETTER}][${LETTER} .-]*?)(\\s*[:=])`, 'gi');

/**
 * Cuts a value where a setting this system does not know begins. Known labels already end a
 * value; without this, "Clarity: -2 ISO: 400" would store "-2 ISO: 400" as the clarity.
 * @returns the value proper, and the unknown remainder to report as unread
 */
const splitStray = (
  segment: string,
  parts: ReadonlySet<string>,
): [value: string, stray: string] => {
  for (const match of segment.matchAll(NAMED_PART)) {
    if (!match[1]) continue;
    const name = match[2]!.trim().split(/\s+/).at(-1)!;
    // Something has to come before it: "Label: Auto: note" opens with the value itself.
    if (parts.has(name.toLowerCase()) || !tidy(segment.slice(0, match.index))) continue;
    return [segment.slice(0, match.index), tidy(segment.slice(match.index))];
  }
  return [segment, ''];
};

/**
 * Builds the test for what a value looks like when no colon says where the name ends: a number,
 * or one of the words the system's values open with.
 */
const valueStartOf = (openers: readonly string[]) =>
  new RegExp(`^([+-]?\\s*\\d|(${openers.join('|')})(?![${LETTER}]))`, 'i');
const GENERIC_OPENERS = ['off', 'weak', 'strong', 'small', 'large', 'auto', 'dr'];

/** Most words a setting name has. */
const NAME_WORDS = 5;

/** The colon-less case of `fixLabels`: a misspelled name at the head of the line. */
const fixHead = (
  line: string,
  byLabel: ReadonlyMap<string, Reader>,
  firstLabel: ReadonlyMap<Reader, string>,
  fixes: Fix[],
  valueStart: RegExp,
) => {
  const words = line.split(/\s+/);
  const heads = Array.from({ length: Math.min(NAME_WORDS, words.length - 1) }, (_, index) => ({
    name: words.slice(0, index + 1).join(' '),
    rest: words.slice(index + 1).join(' '),
  })).reverse();
  // A line that already opens with a known name needs no fixing.
  if (heads.some(({ name }) => byLabel.has(squash(name)))) return line;
  for (const { name, rest } of heads) {
    const key = squash(name);
    // A name is words: "Colr +1" is a name and its value, not a longer name.
    const wordy = name.split(' ').every(word => !/\d/.test(word) && !valueStart.test(word));
    if (!wordy || !/^[a-z0-9]+$/.test(key) || !valueStart.test(rest)) continue;
    const reader = closestEntry(key, byLabel);
    if (!reader) continue;
    const label = firstLabel.get(reader)!;
    fixes.push({ at: 0, from: name });
    return `${label} ${rest}`;
  }
  return line;
};

/** Most words a misspelled name in the middle of a line has. */
const MID_NAME_WORDS = 3;

// A word that only separates: "|", "·", "/".
const SEPARATOR = /^[^a-z0-9]+$/i;

// A word a value ends with: a number, or a shift step ("B-5", "DR400").
const ENDS_NUMBER = /\d[%.,;]?$/;

/** A name rewritten in a line: where the known name now starts, and what was written. */
type Fix = { at: number; from: string };

/**
 * The colon-less case of `fixLabels` past the head of the line: "Classic Neg. Hightlight -1".
 * A name is only looked at between two values, right after one ends and with one following, so
 * the words of a sentence ("and the colr +2 is nice") are never taken for a setting.
 * @returns the line, and where each name was rewritten in it
 */
const fixMiddle = (
  line: string,
  byLabel: ReadonlyMap<string, Reader>,
  firstLabel: ReadonlyMap<Reader, string>,
  fixes: readonly Fix[],
  valueStart: RegExp,
  isValue: (text: string) => boolean,
) => {
  const words = line.split(/\s+/);
  const starts = [...line.matchAll(/\S+/g)].map(match => match.index);
  // By word, so the names rewritten before stay put as words are joined.
  const fixedAt = new Map<number, string>();
  for (const { at, from } of fixes) {
    const index = starts.indexOf(at);
    if (index >= 0) fixedAt.set(index, from);
  }
  // "Film Simulation Classic Neg. Hightlight": what ends right before may be a value of a few words.
  const endsValue = (at: number) => {
    // A separator on its own ("Off | CCFXB Weak") stands between the value and the name.
    let index = at;
    while (index > 1 && SEPARATOR.test(words[index - 1]!)) index--;
    return (
      ENDS_NUMBER.test(words[index - 1]!) ||
      valueStart.test(words[index - 1]!) ||
      Array.from({ length: Math.min(NAME_WORDS, index) }, (_, back) =>
        words.slice(index - back - 1, index).join(' '),
      ).some(isValue)
    );
  };
  // A known name starting here is read as it is: "Color +1" is Color and its value.
  const named = (index: number) =>
    fixedAt.has(index) ||
    Array.from({ length: NAME_WORDS }, (_, count) =>
      squash(words.slice(index, index + count + 1).join(' ')),
    ).some(key => byLabel.has(key));
  // A name is words, so it ends before the first number or value word.
  const wordsOfName = (index: number) => {
    let count = 0;
    while (
      count < MID_NAME_WORDS &&
      index + count < words.length - 1 &&
      /^[a-z]/i.test(words[index + count]!) &&
      !/\d/.test(words[index + count]!) &&
      !valueStart.test(words[index + count]!)
    )
      count++;
    return count;
  };
  // The value after a name must end where a value can: at the end of the line, a separator, or
  // the next setting. "Sharpen 2 stops less" goes on as a sentence, so "Sharpen" is no name.
  const valueEnds = (at: number) => {
    const next = words[at + 1];
    return (
      next === undefined ||
      /[,;|]$/.test(words[at]!) ||
      named(at + 1) ||
      valueStart.test(next) ||
      // More of the value: "Auto R+3 B-5", "Daylight 5600K".
      /\d/.test(next) ||
      valueStart.test(words[at + 2] ?? '')
    );
  };
  for (let index = 1; index < words.length - 1; index++) {
    if (named(index) || !endsValue(index)) continue;
    for (let longest = wordsOfName(index); longest > 0; longest--) {
      const key = squash(words.slice(index, index + longest).join(' '));
      const rest = words.slice(index + longest).join(' ');
      if (!/^[a-z]+$/.test(key) || !valueStart.test(rest) || !valueEnds(index + longest)) continue;
      const reader = closestEntry(key, byLabel);
      if (!reader) continue;
      // "Mnochromatic Color WC +2": of the words that read as that name, the ones nearest to how
      // it is spelled, so a word of the value ("WC") is not taken into the name. On a tie the
      // longer wins: "Clr Chrome Effect" is as near as "Clr Chrome" and the name has all three.
      const labels = [...byLabel].filter(([, other]) => other === reader).map(([label]) => label);
      const distance = (count: number) => {
        const written = squash(words.slice(index, index + count).join(' '));
        return Math.min(...labels.map(label => editDistance(written, label)));
      };
      const count = Array.from({ length: longest }, (_, fewer) => longest - fewer).reduce(
        (best, fewer) =>
          closestEntry(squash(words.slice(index, index + fewer).join(' ')), byLabel) === reader &&
          distance(fewer) < distance(best)
            ? fewer
            : best,
      );
      // Nearer without its last words, but those words do not open a value ("WC +2"): which
      // words are the name is not clear, so the name is left as written rather than guessed.
      if (!valueStart.test(words.slice(index + count).join(' '))) break;
      const name = words.slice(index, index + count).join(' ');
      words.splice(index, count, firstLabel.get(reader)!);
      for (const [at, from] of [...fixedAt]
        .filter(([at]) => at > index)
        .sort(([a], [b]) => a - b)) {
        fixedAt.delete(at);
        fixedAt.set(at - count + 1, from);
      }
      fixedAt.set(index, name);
      break;
    }
  }
  const offsets = words.map((_, index) => words.slice(0, index).join(' ').length + (index && 1));
  return {
    text: words.join(' '),
    fixed: new Map([...fixedAt].map(([index, from]) => [offsets[index]!, from])),
  };
};

/**
 * Rewrites misspelled setting names in a line to the names the reader knows, so
 * "Hightlight: -1" is read as Highlight. A name is looked at when a colon follows it, when it
 * opens the line and a value plainly follows ("Hightlight -1"), or when it stands between two
 * values ("Classic Neg. Hightlight -1").
 * @param isValue whether a text reads as values alone, with no name ("Classic Neg.")
 * @returns the line with known names, and what was written where each was rewritten, by where
 * the name starts: a name spelled right elsewhere in the line is not a guess
 */
const fixLabels = (
  line: string,
  byLabel: ReadonlyMap<string, Reader>,
  parts: ReadonlySet<string>,
  valueStart: RegExp,
  isValue: (text: string) => boolean,
) => {
  const fixes: Fix[] = [];
  // How much the line has grown before the name being looked at, as names are rewritten.
  let shift = 0;
  const firstLabel = new Map([...byLabel].reverse().map(([label, reader]) => [reader, label]));
  const text = line.replace(
    NAMED_PART,
    (whole, lead: string, name: string, colon: string, offset: number) => {
      const words = name.trim().split(/\s+/);
      if (parts.has(words.at(-1)!.toLowerCase())) return whole;
      // "…Small Colr: +3": the name may trail words of the value before it, so the longest
      // ending that is a name wins.
      for (let start = 0; start < words.length; start++) {
        const candidate = words.slice(start).join(' ');
        const key = squash(candidate);
        if (byLabel.has(key)) return whole;
        if (!/^[a-z0-9]+$/.test(key)) continue;
        const reader = closestEntry(key, byLabel);
        if (!reader) continue;
        const label = firstLabel.get(reader)!;
        const before = words.slice(0, start).join(' ');
        const rewritten = `${lead}${[before, label].filter(Boolean).join(' ')}${colon}`;
        fixes.push({
          at: offset + shift + lead.length + (before ? before.length + 1 : 0),
          from: candidate,
        });
        shift += rewritten.length - whole.length;
        return rewritten;
      }
      return whole;
    },
  );
  const headed = fixes.length > 0 ? text : fixHead(text, byLabel, firstLabel, fixes, valueStart);
  return fixMiddle(headed, byLabel, firstLabel, fixes, valueStart, isValue);
};

/**
 * Tells what number a value may stand for when letters that look like digits are read as digits:
 * "-l" as "-1", "+O" as "+0". Text lifted off a screenshot makes these swaps.
 */
const misreadNumber = (value: string) => {
  const digits = value.replace(/[lI|]/g, '1').replace(/[oO]/g, '0');
  return isPlainNumber(digits) ? digits : undefined;
};

// A number followed by words, as when a line runs on past a setting: "+2 ISO up to 3200". Not a
// range or a choice ("-1 to +1", "+1 up to +2", "+1 or +2", "+1 vs +2"), which is no single value to keep.
const NUMBER_THEN_WORDS =
  /^([+-]?\s*\d+(?:[.,]\d+)?)\s+(?!(?:to|or|and|versus|vs\.?|through|thru|up\s+(?:to|through))\b)([a-z].*)$/i;

/**
 * Tells why a system's form could not hold a value, or nothing when it can. The form's own field
 * definitions decide, so pasting accepts exactly what the controls offer. Typed fields take
 * anything, unless the system's own rules say otherwise.
 */
const misfit = (
  system: RecipeSystem,
  spec: PasteSpec,
  key: string,
  value: string,
): string | undefined => {
  const field = SYSTEMS[system].fields.find(item => item.key === key);
  if (field?.type === 'select' || field?.type === 'segmented') {
    const options = (field.options ?? []).map(option => option.value);
    return readOption(value, options).kind === 'other'
      ? `not one of ${options.join(', ')}`
      : undefined;
  }
  if (field?.type !== 'scale' || !field.scale) return spec.misfit(key, value);
  const { scale } = field;
  if (readScale(value, scale).kind !== 'other') return undefined;
  if (!isPlainNumber(value)) {
    const digits = misreadNumber(value);
    return digits ? `may be ${digits}` : 'not a number';
  }
  const number = Number(value);
  return number < scale.min || number > scale.max
    ? `outside ${scaleText(scale)}`
    : `not in ${scale.step === 1 ? 'whole' : scale.step} steps`;
};

// A Korean name may carry a particle, as nouns do in a sentence. It counts as one only when it
// ends the word, so the first syllable of a following word is not mistaken for it.
const PARTICLE = new RegExp(`^(${KOREAN_PARTICLES.join('|')})(?=[\\s:=]|$)`);
const ENDS_IN_HANGUL = new RegExp(`[${HANGUL}]$`);

/** Where a setting's value begins: after its name, and after a particle on a Korean name. */
const valueStart = (line: string, match: RegExpMatchArray) => {
  const end = match.index! + match[0].length;
  const particle = ENDS_IN_HANGUL.test(match[0]) ? line.slice(end).match(PARTICLE) : null;
  return end + (particle?.[0].length ?? 0);
};

/**
 * Writes a table row copied from a page or a chat ("| Hue | 0 |", or cells split by a tab) as
 * "Hue: 0". Only when the first cell is a setting's name: "Classic Chrome | DR400" is not a row.
 */
const unrow = (line: string, byLabel: ReadonlyMap<string, Reader>) => {
  const cells = line.split(/\s*[|\t]\s*/).filter(Boolean);
  // Chats mark names in bold.
  const name = cells[0]?.replace(/\*/g, '') ?? '';
  return cells.length > 1 && byLabel.has(squash(name))
    ? `${name}: ${cells.slice(1).join(', ')}`
    : line;
};

/**
 * Reads camera settings out of pasted or typed text: a recipe copied from a post, a message, a
 * table, or the text iOS lifts off a screenshot. Each `Label: value` is put into the matching
 * field. A setting the text does not mention stays absent, and a value the form could not hold
 * (an unknown film simulation) is left unread.
 *
 * For Fujifilm and Ricoh, colons and line breaks are optional once a line has opened with a
 * setting: "classic neg dr400 wb auto r+3 b-5 hl-1 sh-2" is read whole. In a line that opens
 * with anything else, only names followed by a colon count, so prose is not taken for settings.
 *
 * Misspellings of a known name or value ("Hightlight", "da40" for DR400) are filled in as the
 * nearest known word when exactly one is near. Numbers and free text are never corrected: a
 * number the form cannot hold is handed back, and when a setting is given twice with different
 * values the first is kept and the other flagged. Everything of the kind is returned in `flags`
 * and `unread` — the caller must show them.
 *
 * Fujifilm and Ricoh are read by the spellings recipes commonly use, in English and Korean;
 * other systems by their field labels.
 * @param system camera system whose fields the text is read into
 * @param text pasted text
 * @returns the settings found, what to check among them, and the lines that named none
 */
export const parseRecipeText = (system: RecipeSystem, text: string): ParsedRecipeText => {
  const spec = SPECS[system];
  const { byLabel, pattern } = buildMatcher(spec?.readers ?? genericReaders(system));
  const parts = new Set(spec?.parts ?? FUJI_PASTE.parts);
  const opensValue = valueStartOf(spec?.openers ?? GENERIC_OPENERS);
  const settings: RecipeSettings = {};
  const guessed = new Map<string, PasteFlag>();
  const repeated = new Map<string, PasteFlag>();
  // Fields filled from a line that did not name them.
  const unnamed = new Set<string>();
  const unread: string[] = [];
  const names = writtenLabels(system);
  // Values read off the current line that the form could not hold, reported with the line.
  let refused: string[] = [];
  // Words cut off the end of a number on the current line, reported with the line.
  let trailing: string[] = [];
  let writes = 0;

  const refuse = (value: string, why: string) => {
    writes++;
    refused.push(`${value} — ${why}`);
  };
  const store = (key: string, written: string, guess?: Pick<PasteFlag, 'kind' | 'from'>) => {
    // Without colons a value runs to the next known name, so a number can carry the words that
    // follow it. The number is kept and the words handed back.
    const cut = written.match(NUMBER_THEN_WORDS);
    const scaled = SYSTEMS[system].fields.find(item => item.key === key)?.type === 'scale';
    // Cut off, the number is written the plain way as a value on its own is: "-1,5" as "-1.5".
    const value = spec && scaled && cut ? cut[1]!.replace(/\s+/g, '').replace(',', '.') : written;
    if (value !== written) trailing.push(cut![2]!);
    // Values of these systems are picked from the camera's menu. One the menu does not have is
    // not filled in to be corrected later: it is handed back, as written, with what is wrong.
    const wrong = spec && misfit(system, spec, key, value);
    if (wrong) return refuse(`${names[key] ?? key}: ${value}`, wrong);
    writes++;
    const current = settings[key];
    // The first value stated outright stands. It replaces an earlier guess, or one read off a
    // line that did not name the setting (which may have been the recipe's name); a later guess
    // does not replace it; and a later, different statement — a second recipe in the same text,
    // most often — is reported instead of silently winning.
    if (current !== undefined && !guessed.has(key) && !(unnamed.has(key) && !guess)) {
      if (!guess && current !== value && !repeated.has(key))
        repeated.set(key, { key, kind: 'repeat', from: value, to: current });
      return;
    }
    if (current !== undefined && guess) return;
    settings[key] = value;
    unnamed.delete(key);
    if (guess) guessed.set(key, { key, to: value, ...guess });
    else guessed.delete(key);
  };
  const valuePut: Put = (key, value, from) =>
    store(key, value, from ? { kind: 'value', from } : undefined);

  /** Reads text that names no setting. `sure` takes only what is spelled right. */
  const readBare = (part: string, sure: boolean) => {
    for (const { key, value, guessed: isGuess } of spec?.bare(part) ?? []) {
      if (sure && isGuess) continue;
      // The first one given wins, unless that one was only a guess.
      if (settings[key] !== undefined && (isGuess || !guessed.has(key))) continue;
      valuePut(key, value, isGuess ? part : undefined);
      if (settings[key] === value) unnamed.add(key);
    }
  };

  const isValue = (part: string) => {
    const finds = spec?.bare(part) ?? [];
    return finds.length > 0 && finds.every(find => !find.guessed);
  };

  const lines = text
    // Full-width digits, signs and colons become their plain forms.
    .normalize('NFKC')
    .replace(/[−–—]/g, '-')
    .split(/\r?\n/)
    .map(line => line.replace(/^[\s•·*\->]+/, '').trim())
    .filter(Boolean);

  for (const original of lines) {
    const before = writes;
    refused = [];
    trailing = [];
    const row = spec ? unrow(original, byLabel) : original;
    const { text: line, fixed } = fixLabels(row, byLabel, parts, opensValue, isValue);
    const matches = [...line.matchAll(pattern)];
    const head = tidy(line.slice(0, matches[0]?.index ?? 0));
    const headFinds = head ? (spec?.bare(head) ?? []).filter(find => !find.guessed) : [];
    // Whether the line has opened with a setting. From there on it is a list of settings, and a
    // name needs no colon as long as a value follows it.
    let listing = headFinds.length > 0;
    let valueFrom = 0;
    // A label counts when it opens the line or is followed by a colon. A label word in the
    // middle of a sentence ("the color is muted") names no setting.
    const labels: { match: RegExpExecArray; named: boolean }[] = [];
    matches.forEach((match, index) => {
      const start = valueStart(line, match);
      const after = line.slice(start);
      const reader = byLabel.get(squash(match[0]));
      // The value may end at any later name, so "daylight r+3 hl-1" is tried without the "hl-1".
      const ends = [...matches.slice(index + 1).map(next => next.index), line.length];
      const valued =
        opensValue.test(after.trim()) ||
        ends.some(end => Boolean(reader?.opens?.(line.slice(start, end))));
      // "Dynamic range: DR400" — what follows a name directly is its value, not another name.
      const apart = tidy(line.slice(valueFrom, match.index)) !== '';
      const opening = match.index === 0 && (!reader?.free || valued);
      const follows = match.index > 0 && Boolean(spec) && apart && valued;
      const named = /^\s*[:=]/.test(after) || opening || (listing && follows);
      // In a line that opened with other words, a name without a colon is not read, but the
      // value before it still ends there: "For soft light, Color: +1 Clarity -2".
      if (!named && !(labels.length > 0 && follows)) return;
      if (match.index === 0) listing = true;
      valueFrom = start;
      labels.push({ match, named });
    });
    if (labels.length > 0) readBare(head, true);

    const strays: string[] = [];
    // In a list of settings, a name whose value was not understood is reported, not skipped.
    const skipped = tidy(line.slice(matches[0]?.index ?? 0, labels[0]?.match.index ?? 0));
    if (headFinds.length > 0 && skipped) strays.push(skipped);
    labels.forEach(({ match, named }, index) => {
      const start = valueStart(line, match);
      const end = labels[index + 1]?.match.index ?? line.length;
      if (!named) {
        strays.push(tidy(line.slice(match.index, end)));
        return;
      }
      const [value, stray] = splitStray(line.slice(start, end), parts);
      const label = squash(match[0]);
      const misspelled = fixed.get(match.index);
      const writesBefore = writes;
      const unused = byLabel
        .get(label)
        ?.read(
          value,
          misspelled
            ? (key, found) => store(key, found, { kind: 'label', from: misspelled })
            : valuePut,
          refuse,
        );
      // A setting that was named but whose value could not be used is reported with its name,
      // so it is not lost just because another setting on the line was read.
      if (writes === writesBefore) strays.push(tidy(line.slice(match.index, start) + value));
      else if (unused) strays.push(unused);
      if (stray) strays.push(stray);
    });

    if (labels.length === 0) readBare(line, false);

    if (writes === before) unread.push(original);
    else unread.push(...refused, ...strays, ...trailing);
  }

  // In the order the fields were filled, so the list reads like the form.
  const order = Object.keys(settings);
  const flags = [...guessed.values(), ...repeated.values()].sort(
    (a, b) => order.indexOf(a.key) - order.indexOf(b.key),
  );
  const said = (line: string) =>
    spec?.moot?.some(({ line: pattern, key, except }) => {
      const value = settings[key];
      return pattern.test(line) && value !== undefined && value !== except;
    });
  return { settings, flags, unread: unread.filter(line => !said(line)) };
};

/** How many more settings another system has to read before it is suggested. */
const CLEARLY_MORE = 2;

/**
 * Finds the system a pasted recipe seems to be written for, when that is not the one it is being
 * read into. A line that is a system's name decides (copied recipes carry one); otherwise
 * Fujifilm and Ricoh are compared by how much of the text each can read.
 * @param system camera system the text is being read into
 * @param text pasted text
 * @returns the other system, or undefined when the chosen one is right or it is not clear
 */
export const betterSystem = (system: RecipeSystem, text: string): RecipeSystem | undefined => {
  const lines = new Set(text.split(/\r?\n/).map(line => line.trim().toLowerCase()));
  const named = (Object.keys(SYSTEMS) as RecipeSystem[]).find(
    id => id !== 'other' && lines.has(SYSTEMS[id].label.toLowerCase()),
  );
  if (named) return named === system ? undefined : named;
  const read = (id: RecipeSystem) => Object.keys(parseRecipeText(id, text).settings).length;
  const now = read(system);
  return (Object.keys(SPECS) as RecipeSystem[]).find(
    id => id !== system && read(id) >= now + CLEARLY_MORE,
  );
};
