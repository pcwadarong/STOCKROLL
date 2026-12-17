import { describe, expect, it } from 'vitest';

import { compensationLabel, compensationText, readCompensation } from './ricoh-controls';

describe('readCompensation', () => {
  it('when a point is written as recipes or the camera write it, it must read as the same point', () => {
    for (const text of ['A:10 G:4', 'a10 g4', 'G4:A10', 'A+10, G+4', 'B-10 M-4'])
      expect(readCompensation(text)).toEqual({ kind: 'value', value: { x: 10, y: 4 } });
  });

  it('when blue and magenta are given, they must be the minus ends', () => {
    expect(readCompensation('B:3 M:2')).toEqual({ kind: 'value', value: { x: -3, y: -2 } });
  });

  it('when nothing is stored, it must read as not set rather than as the middle', () => {
    expect(readCompensation('')).toEqual({ kind: 'empty' });
    expect(readCompensation(undefined)).toEqual({ kind: 'empty' });
  });

  it('when the text is something the grid cannot show, it must read as text', () => {
    for (const text of ['A:15 G:0', 'A:2 B:3', 'a bit warm', 'A:2.5', 'A:2 G:1 or so', 'A:100'])
      expect(readCompensation(text)).toEqual({ kind: 'other' });
  });
});

describe('compensationText', () => {
  it('when a point is picked, it must read back as the same point', () => {
    for (const point of [
      { x: 14, y: -14 },
      { x: -1, y: 1 },
      { x: 0, y: 0 },
    ])
      expect(readCompensation(compensationText(point))).toEqual({ kind: 'value', value: point });
  });

  it('when an axis is not known, it must be left out rather than written as zero', () => {
    expect(compensationText({ x: 2 })).toBe('A:2');
  });
});

describe('compensationLabel', () => {
  it('when a point is announced, it must name the side of each axis', () => {
    expect(compensationLabel({ x: -3, y: 4 })).toBe('Blue 3, Green 4');
  });
});
