import { describe, expect, it } from 'vitest';

import { MAX_ROW_STRETCH, UNKNOWN_RATIO, wallRows } from './profile-wall';

const photo = (id: string, ratio = 0.8) => ({ id, ratio });
const ids = (rows: ReturnType<typeof wallRows>) =>
  rows.map(row => row.photos.map(p => p.id).join(''));

describe('wallRows', () => {
  it('when every photo is a portrait, it must put the aimed number in each row', () => {
    const rows = wallRows(
      ['a', 'b', 'c', 'd'].map(id => photo(id)),
      2,
    );
    expect(ids(rows)).toEqual(['ab', 'cd']);
    expect(rows.every(row => row.spare === 0)).toBe(true);
  });

  it('when photos are set in rows, it must keep their order', () => {
    const rows = wallRows(
      ['a', 'b', 'c', 'd', 'e', 'f'].map(id => photo(id, 1.5)),
      3,
    );
    expect(ids(rows).join('')).toBe('abcdef');
  });

  it('when an odd photo would be left alone at the end, it must share a row instead', () => {
    const rows = wallRows(
      ['a', 'b', 'c', 'd', 'e'].map(id => photo(id)),
      2,
    );
    expect(rows.at(-1)!.photos.length).toBeGreaterThan(1);
  });

  it('when a panorama is wide enough alone, it must take a row of its own', () => {
    const rows = wallRows([photo('a'), photo('b'), photo('p', 3), photo('c'), photo('d')], 2);
    expect(ids(rows)).toEqual(['ab', 'p', 'cd']);
  });

  it('when one portrait is the only photo, it must stop short of the full width', () => {
    const [row] = wallRows([photo('a')], 2);
    expect(row!.spare).toBeCloseTo((2 * UNKNOWN_RATIO) / MAX_ROW_STRETCH - 0.8);
  });

  it('when photos are in one column, it must give each photo its own row', () => {
    expect(ids(wallRows([photo('a'), photo('p', 3), photo('b', 1.5)], 1))).toEqual(['a', 'p', 'b']);
  });

  it('when a ratio is not known, it must treat the photo as a portrait', () => {
    expect(ids(wallRows([photo('a', 0), photo('b', 0)], 2))).toEqual(['ab']);
  });

  it('when there are no photos, it must return no rows', () => {
    expect(wallRows([], 3)).toEqual([]);
  });
});
