import { describe, expect, it } from 'vitest';

import { clampDrag, dropIndex } from './drop-index';

// Four rows, 50px tall, one under another.
const rows = [0, 50, 100, 150].map(top => ({ top, height: 50 }));

describe('dropIndex', () => {
  it('when the row has not passed a neighbor’s middle, it must stay where it was', () => {
    expect(dropIndex(rows, 1, 20)).toBe(1);
    expect(dropIndex(rows, 1, -20)).toBe(1);
  });

  it('when the row’s bottom passes the middle of rows below, it must land after the last one passed', () => {
    expect(dropIndex(rows, 0, 30)).toBe(1);
    expect(dropIndex(rows, 0, 80)).toBe(2);
  });

  it('when the row’s top passes a neighbor’s middle going up, it must land before it', () => {
    expect(dropIndex(rows, 3, -30)).toBe(2);
    expect(dropIndex(rows, 3, -200)).toBe(0);
  });

  it('when a taller row is held at the top end of the list, it must land first', () => {
    const mixed = [
      { top: 0, height: 40 },
      { top: 40, height: 40 },
      { top: 80, height: 90 },
    ];
    expect(dropIndex(mixed, 2, clampDrag(mixed, 2, -500))).toBe(0);
  });
});

describe('clampDrag', () => {
  it('when the drag goes past either end of the list, it must stop at that end', () => {
    expect(clampDrag(rows, 1, -500)).toBe(-50);
    expect(clampDrag(rows, 1, 500)).toBe(100);
  });

  it('when the drag stays inside the list, it must keep the offset', () => {
    expect(clampDrag(rows, 1, 30)).toBe(30);
  });
});
