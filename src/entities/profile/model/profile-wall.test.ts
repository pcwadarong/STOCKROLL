import { describe, expect, it } from 'vitest';

import { wallBlocks } from './profile-wall';

const photo = (id: string, ratio = 0.8) => ({ id, ratio });
const ids = (blocks: ReturnType<typeof wallBlocks>) =>
  blocks.map(block =>
    block.kind === 'wide'
      ? `wide:${block.photo.id}`
      : block.columns.map(c => c.map(p => p.id).join('')).join('|'),
  );

describe('wallBlocks', () => {
  it('when every photo is ordinary, it must set them all in one run of columns', () => {
    expect(
      ids(
        wallBlocks(
          ['a', 'b', 'c', 'd'].map(id => photo(id)),
          2,
        ),
      ),
    ).toEqual(['ac|bd']);
  });

  it('when a photo is taller, it must send the next one to the shorter column', () => {
    const blocks = wallBlocks([photo('a', 0.3), photo('b'), photo('c'), photo('d')], 2);
    expect(ids(blocks)).toEqual(['a|bcd']);
  });

  it('when photos are very tall, it must still tell which column is shorter', () => {
    const blocks = wallBlocks([photo('a', 0.05), photo('b', 0.1), photo('c')], 2);
    expect(ids(blocks)).toEqual(['a|bc']);
  });

  it('when a panorama comes before two rows are filled, it must wait until they are', () => {
    const blocks = wallBlocks(
      [photo('a'), photo('p', 3), photo('b'), photo('c'), photo('d'), photo('e')],
      2,
    );
    expect(ids(blocks)).toEqual(['ac|bd', 'wide:p', 'e|']);
  });

  it('when a panorama is still waiting at the end, it must close the wall', () => {
    expect(ids(wallBlocks([photo('p', 3), photo('a')], 2))).toEqual(['a|', 'wide:p']);
  });

  it('when photos are in one column, it must place a panorama where it comes', () => {
    expect(ids(wallBlocks([photo('a'), photo('p', 3), photo('b')], 1))).toEqual([
      'a',
      'wide:p',
      'b',
    ]);
  });
});
