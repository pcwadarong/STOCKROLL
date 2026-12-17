import { describe, expect, it } from 'vitest';

import * as server from '../../../worker/search';

import { searchText, searchWords } from './fold-search';

describe('fold-search', () => {
  it('when text is folded in the browser, it must come out as the server folds it', () => {
    for (const text of [
      'Fujinon XF 16–80mm F2.8',
      'ＸＴ５０ 여행',
      ' - ',
      'a_b—c‑d\tÉ\nİ',
      '100% *star*',
    ]) {
      expect(searchWords(text)).toEqual(server.searchWords(text));
      expect(searchText([text, null, 400])).toBe(server.searchText([text, null, 400]));
    }
  });
});
