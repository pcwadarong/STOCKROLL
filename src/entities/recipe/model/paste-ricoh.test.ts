import { describe, expect, it } from 'vitest';

import { parseRecipeText } from './parse-recipe-text';
import { RICOH_IMAGE_CONTROLS, RICOH_WHITE_BALANCES } from './systems';

const read = (text: string) => parseRecipeText('ricoh', text);

describe('parseRecipeText (Ricoh GR)', () => {
  it('when a GR III recipe is pasted as recipe sites write it, it must fill every setting', () => {
    const text = [
      'Effect: Positive Film',
      'Saturation: +3',
      'High/Low Key: -2',
      'Contrast: -2',
      'Contrast (Highlight): +2',
      'Contrast (Shadow): -4',
      'Grain Effect: 3',
      'Highlight Correction: On',
      'Shadow Correction: Low',
      'Peripheral Illumination Correction: On',
      'High-ISO Noise Reduction: Off',
      'White Balance: CT 7000K',
      'WB Compensation: A:10 G:4',
      'ISO: up to ISO 6400',
    ].join('\n');
    expect(read(text)).toEqual({
      settings: {
        simulation: 'Positive Film',
        saturation: '+3',
        highLowKey: '-2',
        contrast: '-2',
        contrastHighlight: '+2',
        contrastShadow: '-4',
        grainEffect: '3',
        highlightCorrection: 'On',
        shadowCorrection: 'Low',
        peripheralCorrection: 'On',
        noiseReduction: 'Off',
        whiteBalance: '7000K',
        wbCompensation: 'A:10 G:4',
      },
      flags: [],
      unread: ['ISO: up to ISO 6400'],
    });
  });

  it('when a GR IV recipe gives grain as size and intensity, it must fill each from its own number', () => {
    expect(
      read('Image Control Effect: Cinema (Yellow)\nGrain: On\nGrain Size/Intensity: 2 / 3'),
    ).toEqual({
      settings: { simulation: 'Cinema (Yellow)', grainSize: '2', grainEffect: '3' },
      flags: [],
      unread: [],
    });
  });

  it('when grain is only said to be on, it must hand that back rather than pick a step', () => {
    expect(read('Grain: On')).toEqual({ settings: {}, flags: [], unread: ['Grain: On'] });
  });

  it('when a compensation is written in any order, it must be stored amber–blue first', () => {
    for (const text of ['WB Compensation: G:8 B:9', 'wb b9 g8', 'b9 g8', 'wb compensation G8:B9'])
      expect(read(text).settings).toEqual({ wbCompensation: 'B:9 G:8' });
  });

  it('when only one axis is given, it must not write the other as zero', () => {
    expect(read('wb auto a+2')).toMatchObject({
      settings: { whiteBalance: 'Auto White Balance', wbCompensation: 'A:2' },
    });
  });

  it('when a compensation is off the grid or names an axis twice, it must be handed back', () => {
    expect(read('WB Compensation: A:15').unread).toEqual([
      'WB compensation: A:15 — outside 14 steps either way',
    ]);
    expect(read('WB Compensation: A:2 B:3').unread).toEqual([
      'WB compensation: A:2 B:3 — one axis is given twice',
    ]);
  });

  it('when a number is outside the slider, it must be handed back with the range', () => {
    expect(read('Saturation: +9')).toEqual({
      settings: {},
      flags: [],
      unread: ['Saturation: +9 — outside -4 to +4'],
    });
  });

  it('when a whole recipe is typed on one line, it must read every setting', () => {
    expect(
      read('negative film wb auto a2 g1 saturation -1 contrast highlight -2 shading -1').settings,
    ).toEqual({
      simulation: 'Negative Film',
      whiteBalance: 'Auto White Balance',
      wbCompensation: 'A:2 G:1',
      saturation: '-1',
      contrastHighlight: '-2',
      shading: '-1',
    });
  });

  it('when a settings table from a chat is pasted, it must read its rows', () => {
    const table = [
      '| Setting | Value |',
      '|---|---|',
      '| Image Control | Negative Film |',
      '| High/Low Key | +1 |',
      '| Contrast Highlight | -2 |',
      '| WB | Auto |',
      '| WB Shift | A2 G1 |',
    ].join('\n');
    expect(read(table).settings).toEqual({
      simulation: 'Negative Film',
      highLowKey: '+1',
      contrastHighlight: '-2',
      whiteBalance: 'Auto White Balance',
      wbCompensation: 'A:2 G:1',
    });
  });

  it('when any listed look or white balance is written out, it must be read as itself, unflagged', () => {
    for (const look of RICOH_IMAGE_CONTROLS)
      expect(read(`Image control: ${look}`)).toEqual({
        settings: { simulation: look },
        flags: [],
        unread: [],
      });
    for (const name of RICOH_WHITE_BALANCES)
      expect(read(`White balance: ${name}`)).toEqual({
        settings: { whiteBalance: name },
        flags: [],
        unread: [],
      });
  });

  it('when a named white balance is followed by another setting, it must keep both', () => {
    expect(read('positive film wb daylight a2 g1 saturation -1')).toEqual({
      settings: {
        simulation: 'Positive Film',
        wbCompensation: 'A:2 G:1',
        whiteBalance: 'Daylight',
        saturation: '-1',
      },
      flags: [],
      unread: [],
    });
    expect(read('positive film wb fluorescent daylight color saturation -1').settings).toEqual({
      simulation: 'Positive Film',
      whiteBalance: 'Fl. - Daylight Color',
      saturation: '-1',
    });
  });

  it('when a grain number is not a step the camera has, it must be handed back as written', () => {
    expect(read('Grain size: -2')).toMatchObject({
      settings: {},
      unread: ['Grain size: -2 — not one of 1, 2, 3'],
    });
    expect(read('Grain effect: 1.5')).toMatchObject({
      settings: {},
      unread: ['Grain effect: 1.5 — not one of Off, 1, 2, 3'],
    });
    expect(read('Grain size/intensity: -2 / -3')).toMatchObject({
      settings: {},
      unread: ['Grain size/intensity: -2 / -3'],
    });
    expect(read('Grain size/intensity: 2-3').settings).toEqual({
      grainSize: '2',
      grainEffect: '3',
    });
  });

  it('when a line opens with other words, it must read only the names a colon follows', () => {
    expect(read('For soft light, Saturation: +1 Hue -2')).toEqual({
      settings: { saturation: '+1' },
      flags: [],
      unread: ['Hue -2'],
    });
    expect(read('Saturation: +1 Hue -2').settings).toEqual({ saturation: '+1', hue: '-2' });
  });

  it('when the compensation is named without a colon, it must be read after another setting', () => {
    expect(read('Saturation -1 WB Compensation A2 G1')).toEqual({
      settings: { saturation: '-1', wbCompensation: 'A:2 G:1' },
      flags: [],
      unread: [],
    });
  });

  it('when grain is said to be on and then off, it must show the line that was not used', () => {
    expect(read('Grain: On\nGrain: Off')).toMatchObject({
      settings: { grainEffect: 'Off' },
      unread: ['Grain: On'],
    });
    expect(read('Grain: On\nGrain: 2')).toMatchObject({
      settings: { grainEffect: '2' },
      unread: [],
    });
  });
});
