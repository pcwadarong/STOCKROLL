// Case, letter width, spaces and dashes are ignored, so "xt50" finds "X-T50" and "16-80" finds
// "16–80mm". Other punctuation is kept: dropping the dot would let "2.8" find "28mm".
// Stored text and typed words go through the same function, or a search stops finding what is
// plainly on screen. Changing it means folding every stored `search_text` again.
const fold = (text: string) =>
  text
    .normalize('NFKC')
    .replace(/[A-Z]/g, letter => letter.toLowerCase())
    .replace(/[ \t\n\r\f\v_\-‐‑‒–—―]+/g, '');

/**
 * Splits what the user typed into the words a record has to contain, folded the way stored text
 * is. A word that folds to nothing (a lone dash) is dropped.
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
