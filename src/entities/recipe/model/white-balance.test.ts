import { describe, expect, it } from 'vitest';

import { FUJI_WHITE_BALANCE_CHOICES } from './fuji-controls';
import { RICOH_WHITE_BALANCES } from './systems';
import { kelvinText, readWhiteBalance } from './white-balance';

describe('readWhiteBalance', () => {
  it('when a listed setting is stored, it must read as that setting', () => {
    expect(readWhiteBalance('Auto White Priority', FUJI_WHITE_BALANCE_CHOICES)).toEqual({
      kind: 'preset',
      value: 'Auto White Priority',
    });
    expect(readWhiteBalance('Custom 2', FUJI_WHITE_BALANCE_CHOICES)).toEqual({
      kind: 'preset',
      value: 'Custom 2',
    });
  });

  it('when a color temperature is stored in any common spelling, it must read as kelvin', () => {
    for (const text of ['5600K', '5600 K', '5600k'])
      expect(readWhiteBalance(text, FUJI_WHITE_BALANCE_CHOICES)).toEqual({
        kind: 'kelvin',
        kelvin: 5600,
        usual: true,
      });
  });

  it('when a temperature is outside 2500–10000 K or off the 10 K step, it must say it is unusual', () => {
    expect(readWhiteBalance('12000K', FUJI_WHITE_BALANCE_CHOICES)).toMatchObject({
      kind: 'kelvin',
      usual: false,
    });
    expect(readWhiteBalance('5655K', FUJI_WHITE_BALANCE_CHOICES)).toMatchObject({
      kind: 'kelvin',
      usual: false,
    });
  });

  it('when the cameras list different settings, a name must count only for the one that lists it', () => {
    expect(readWhiteBalance('CTE', RICOH_WHITE_BALANCES)).toEqual({ kind: 'preset', value: 'CTE' });
    expect(readWhiteBalance('CTE', FUJI_WHITE_BALANCE_CHOICES)).toEqual({ kind: 'other' });
  });

  it('when nothing is stored, it must read as not set', () => {
    expect(readWhiteBalance('', FUJI_WHITE_BALANCE_CHOICES)).toEqual({ kind: 'empty' });
  });

  it('when the text is neither, it must read as text so it is kept as written', () => {
    expect(readWhiteBalance('daylight', FUJI_WHITE_BALANCE_CHOICES)).toEqual({ kind: 'other' });
    expect(readWhiteBalance('Auto, a bit warm', FUJI_WHITE_BALANCE_CHOICES)).toEqual({
      kind: 'other',
    });
  });
});

describe('kelvinText', () => {
  it('when digits are typed, it must store them as a temperature', () => {
    expect(kelvinText('5600')).toBe('5600K');
  });

  it('when the box is emptied, it must store nothing rather than a default', () => {
    expect(kelvinText('')).toBe('');
  });
});
