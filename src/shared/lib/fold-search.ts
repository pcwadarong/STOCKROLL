// A copy of worker/search.ts, which is outside the app bundle. Records kept in this browser must be
// found by the same words as records on the server; fold-search.test.ts compares the two.
const fold = (text: string) =>
  text
    .normalize('NFKC')
    .replace(/[A-Z]/g, letter => letter.toLowerCase())
    .replace(/[ \t\n\r\f\v_\-‐‑‒–—―]+/g, '');

/**
 * Splits what the user typed into the words a record has to contain. Case, letter width, spaces
 * and dashes are ignored, so "xt50" finds "X-T50".
 * @param query the search as typed, words separated by spaces
 * @returns the folded words; empty for a blank search
 */
export const searchWords = (query: string) =>
  query
    .normalize('NFKC')
    .split(/[ \t\n\r\f\v]+/)
    .map(fold)
    .filter(Boolean);

/**
 * Builds the text a record is searched by.
 * @param values the record's free-text values; empty ones may be null or undefined
 * @returns the folded values, kept apart so one field's end does not join the next one's start
 */
export const searchText = (values: readonly unknown[]) =>
  values.map(value => fold(value === null || value === undefined ? '' : String(value))).join('|');
