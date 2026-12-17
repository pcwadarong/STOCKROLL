import { describe, expect, it } from 'vitest';

import {
  FUJI_WHITE_BALANCE_CHOICES,
  readShift,
  shiftChanges,
  shiftLabel,
  shiftSummary,
} from './fuji-controls';
import { parseRecipeText } from './parse-recipe-text';
import { sameSettings } from './recipe';
import { formatRecipeText } from './recipe-lines';
import { SYSTEMS } from './systems';

describe('readShift', () => {
  it('when neither axis is set, it must read as not set', () => {
    expect(readShift('', undefined)).toEqual({ kind: 'empty' });
  });

  it('when both axes are set in any notation, it must read the point', () => {
    expect(readShift('3', '+1.0')).toEqual({ kind: 'value', value: { x: 3, y: 1 } });
  });

  it('when an axis is outside -9 to +9 or not a whole step, it must read as text', () => {
    expect(readShift('+12', '0')).toEqual({ kind: 'other' });
    expect(readShift('+1', '0.5')).toEqual({ kind: 'other' });
    expect(readShift('warm', '')).toEqual({ kind: 'other' });
  });
});

describe('shiftLabel', () => {
  it('when a point is announced, it must name both axes with their signs', () => {
    expect(shiftLabel({ x: 3, y: -2 })).toBe('Red +3, Blue −2');
    expect(shiftLabel({ x: 0, y: 0 })).toBe('Red 0, Blue 0');
  });
});

describe('shiftSummary', () => {
  it('when both axes are set in any notation, it must write them signed', () => {
    expect(shiftSummary('3', '-5')).toBe('R +3 · B -5');
  });

  it('when an axis is not set, it must say so rather than write zero', () => {
    expect(shiftSummary('+2', '')).toBe('R +2 · B not set');
  });

  it('when an axis holds text the grid cannot show, it must write it as stored', () => {
    expect(shiftSummary('+12', '0')).toBe('R +12 · B 0');
  });
});

describe('shiftChanges', () => {
  it('when one axis moves, it must leave the other exactly as stored', () => {
    expect(shiftChanges({ wbShiftR: '3', wbShiftB: '-1' }, { x: 4, y: -1 })).toEqual({
      wbShiftR: '+4',
    });
  });

  it('when an axis was not set, picking a point must set it', () => {
    expect(shiftChanges({ wbShiftR: '+2' }, { x: 2, y: 0 })).toEqual({ wbShiftB: '0' });
  });
});

describe('Fujifilm form values', () => {
  const STORED = {
    simulation: 'Classic Neg.',
    grainStrength: 'Weak',
    grainSize: 'Small',
    whiteBalance: '5600K',
    wbShiftR: '3',
    wbShiftB: '-5',
    dynamicRange: 'DR400',
    highlight: '-1.5',
    shadow: '1',
    color: '+3',
    sharpness: '-1',
    clarity: '-2',
  };

  it('when settings are opened and saved untouched, they must count as unchanged', () => {
    // The controls read these strings but write nothing until touched.
    expect(sameSettings(STORED, { ...STORED })).toBe(true);
  });

  it('when values the controls write are copied as text and pasted back, they must come back the same', () => {
    const written = {
      grainStrength: 'Off',
      grainSize: 'Large',
      colorChrome: 'Strong',
      whiteBalance: '5600K',
      wbShiftR: '+3',
      wbShiftB: '-5',
      dynamicRange: 'Auto',
      highlight: '+1.5',
      shadow: '0',
      noiseReduction: '-4',
      clarity: '+5',
    };
    const text = formatRecipeText('Recipe', 'fujifilm', written);
    expect(parseRecipeText('fujifilm', text).settings).toMatchObject(written);
  });

  it('when any white balance the picker offers is copied and pasted back, it must come back as picked', () => {
    for (const whiteBalance of FUJI_WHITE_BALANCE_CHOICES) {
      const text = formatRecipeText('Recipe', 'fujifilm', { whiteBalance, wbShiftR: '+3' });
      const { settings, flags } = parseRecipeText('fujifilm', text);
      expect(settings).toMatchObject({ whiteBalance, wbShiftR: '+3' });
      expect(flags).toEqual([]);
    }
  });

  it('when a value is outside a slider, pasting must hand it back with the slider range instead of filling it in', () => {
    const { settings, unread } = parseRecipeText('fujifilm', 'Color: +5');
    expect(settings).toEqual({});
    expect(unread).toEqual(['Color: +5 — outside -4 to +4']);
  });

  it('when the form is built, every Fujifilm slider must have its range', () => {
    for (const field of SYSTEMS.fujifilm.fields.filter(item => item.type === 'scale'))
      expect(field.scale).toBeDefined();
  });
});
