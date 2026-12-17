import { describe, expect, it } from 'vitest';

import { touchIntent } from './touch-intent';

describe('touchIntent', () => {
  it('when the finger has barely moved, it must stay undecided so a release reads as a tap', () => {
    expect(touchIntent(0, 0)).toBe('undecided');
    expect(touchIntent(5, -7)).toBe('undecided');
  });

  it('when the finger moves mostly up or down, it must read as a scroll', () => {
    expect(touchIntent(3, -20)).toBe('scroll');
    expect(touchIntent(-10, 20)).toBe('scroll');
  });

  it('when the finger moves mostly sideways in either direction, it must read as a drag', () => {
    expect(touchIntent(20, 3)).toBe('drag');
    expect(touchIntent(-20, 10)).toBe('drag');
  });

  it('when the finger moves on an exact diagonal, it must leave the value alone and scroll', () => {
    expect(touchIntent(12, 12)).toBe('scroll');
  });
});
