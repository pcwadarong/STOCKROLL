import { describe, expect, it } from 'vitest';

import { betterSystem, parseRecipeText } from './parse-recipe-text';
import { matchSimulation } from './paste-fuji';

describe('parseRecipeText (Fujifilm)', () => {
  it('when a post lists a whole recipe, it must put every stated value into its field', () => {
    const { settings, unread } = parseRecipeText(
      'fujifilm',
      [
        'A street recipe that works on gray days too',
        'Classic Negative',
        'DR400',
        'Grain Effect: Strong, Small',
        'Color Chrome Effect: Strong',
        'Color Chrome FX Blue: Strong',
        'White Balance: Auto, R+3 B-5',
        'Highlight: -1.5  Shadow: +1',
        'Color: +3  Sharpness: -1',
        'High ISO NR: -4  Clarity: -2',
      ].join('\n'),
    );

    expect(settings).toEqual({
      simulation: 'Classic Neg.',
      dynamicRange: 'DR400',
      grainStrength: 'Strong',
      grainSize: 'Small',
      colorChrome: 'Strong',
      colorChromeFxBlue: 'Strong',
      whiteBalance: 'Auto',
      wbShiftR: '+3',
      wbShiftB: '-5',
      highlight: '-1.5',
      shadow: '+1',
      color: '+3',
      sharpness: '-1',
      noiseReduction: '-4',
      clarity: '-2',
    });
    expect(unread).toEqual(['A street recipe that works on gray days too']);
  });

  it('when the text holds only white balance, it must fill white balance and nothing else', () => {
    expect(
      parseRecipeText('fujifilm', 'White Balance: Daylight, +2 Red & -4 Blue').settings,
    ).toEqual({ whiteBalance: 'Daylight', wbShiftR: '+2', wbShiftB: '-4' });
  });

  it('when the shift is given on its own line, it must fill the shift without a white balance', () => {
    expect(parseRecipeText('fujifilm', 'WB Shift: R: -2, B: +4').settings).toEqual({
      wbShiftR: '-2',
      wbShiftB: '+4',
    });
    expect(parseRecipeText('fujifilm', 'WB Shift Red +3\nWB Shift Blue −5').settings).toEqual({
      wbShiftR: '+3',
      wbShiftB: '-5',
    });
  });

  it('when a Kelvin white balance has no shift, it must keep the value and invent no shift', () => {
    expect(parseRecipeText('fujifilm', 'White Balance: 5600K').settings).toEqual({
      whiteBalance: '5600K',
    });
  });

  it('when labels come without colons, as copied from a settings table, it must still read them', () => {
    const { settings } = parseRecipeText(
      'fujifilm',
      'Film Simulation CLASSIC Neg.\nGrain Effect Weak / Large\nDynamic Range DR200',
    );
    expect(settings).toEqual({
      simulation: 'Classic Neg.',
      grainStrength: 'Weak',
      grainSize: 'Large',
      dynamicRange: 'DR200',
    });
  });

  it('when a recipe uses the older wording, it must map it to the same fields', () => {
    const { settings } = parseRecipeText(
      'fujifilm',
      'Color Chrome Effect Blue: Weak\nNoise Reduction: -4\nSharpening: -2\nGrain Effect: Off',
    );
    expect(settings).toEqual({
      colorChromeFxBlue: 'Weak',
      noiseReduction: '-4',
      sharpness: '-2',
      grainStrength: 'Off',
    });
  });

  it('when a tone curve line carries H and S, it must read them as highlight and shadow', () => {
    expect(parseRecipeText('fujifilm', 'Tone Curve: H-1 S+2').settings).toEqual({
      highlight: '-1',
      shadow: '+2',
    });
  });

  it('when the simulation is not one the form lists, it must leave the line unread', () => {
    const { settings, unread } = parseRecipeText('fujifilm', 'Film Simulation: Kodachrome 64');
    expect(settings).toEqual({});
    expect(unread).toEqual(['Film Simulation: Kodachrome 64']);
  });

  it('when a setting word appears inside a sentence, it must not be read as that setting', () => {
    const { settings, unread } = parseRecipeText('fujifilm', 'I love the color of this one');
    expect(settings).toEqual({});
    expect(unread).toHaveLength(1);
  });

  it('when a line states a setting the form has no field for, it must report it as unread', () => {
    expect(parseRecipeText('fujifilm', 'ISO: Auto, up to 6400\nClarity: 0')).toEqual({
      settings: { clarity: '0' },
      flags: [],
      unread: ['ISO: Auto, up to 6400'],
    });
  });

  it('when a value is a range rather than a number, it must keep it as written', () => {
    expect(
      parseRecipeText('fujifilm', 'Exposure Compensation: +1/3 to +2/3 (typically)').settings,
    ).toEqual({ exposureCompensation: '+1/3 to +2/3 (typically)' });
  });
});

describe('parseRecipeText (settings the form has no field for)', () => {
  it('when an unknown setting follows a known one on a line, it must not join its value', () => {
    expect(parseRecipeText('fujifilm', 'Clarity: -2 ISO: 400')).toEqual({
      settings: { clarity: '-2' },
      flags: [],
      unread: ['ISO: 400'],
    });
  });

  it('when an unknown setting follows a white balance, it must keep the shift and drop the rest', () => {
    expect(parseRecipeText('fujifilm', 'White Balance: Auto, R: +3 B: -5 ISO: 400')).toEqual({
      settings: { whiteBalance: 'Auto', wbShiftR: '+3', wbShiftB: '-5' },
      flags: [],
      unread: ['ISO: 400'],
    });
  });

  it('when a value itself opens with a colon phrase, it must be kept whole', () => {
    expect(parseRecipeText('other', 'Anything else: Note: use with ND').settings).toEqual({
      extra: 'Note: use with ND',
    });
  });
});

describe('parseRecipeText (guessing at misspellings)', () => {
  it('when a value is a misspelling of one known word, it must fill that word and report the guess', () => {
    expect(parseRecipeText('fujifilm', 'da40')).toEqual({
      settings: { dynamicRange: 'DR400' },
      flags: [{ key: 'dynamicRange', kind: 'value', from: 'da40', to: 'DR400' }],
      unread: [],
    });
  });

  it('when a setting name is misspelled, it must read the value and report the name as guessed', () => {
    const { settings, flags, unread } = parseRecipeText('fujifilm', 'Hightlight: -1  Shadw: +2');
    expect(settings).toEqual({ highlight: '-1', shadow: '+2' });
    expect(flags).toEqual([
      { key: 'highlight', kind: 'label', from: 'Hightlight', to: '-1' },
      { key: 'shadow', kind: 'label', from: 'Shadw', to: '+2' },
    ]);
    expect(unread).toEqual([]);
  });

  it('when a listed value is misspelled, it must fill the nearest and report it', () => {
    const { settings, flags } = parseRecipeText(
      'fujifilm',
      'Film Simulation: Clasic Chrom\nGrain Effect: Stong, Smal\nColor Chrome Effect: week',
    );
    expect(settings).toEqual({
      simulation: 'Classic Chrome',
      grainStrength: 'Strong',
      grainSize: 'Small',
      colorChrome: 'Weak',
    });
    expect(flags.map(flag => [flag.key, flag.from])).toEqual([
      ['simulation', 'Clasic Chrom'],
      ['grainStrength', 'Stong'],
      ['grainSize', 'Smal'],
      ['colorChrome', 'week'],
    ]);
  });

  it('when everything is spelled right, it must report no guess', () => {
    expect(parseRecipeText('fujifilm', 'Classic Negative\nDR400\nColor: +3').flags).toEqual([]);
  });

  it('when two known words are equally near, it must not pick one', () => {
    expect(parseRecipeText('fujifilm', 'DR300')).toEqual({
      settings: {},
      flags: [],
      unread: ['DR300'],
    });
  });

  it('when a Fujifilm number is outside its range, it must not be filled in but handed back with the range', () => {
    expect(parseRecipeText('fujifilm', 'Highlight: -15\nColor: +3')).toEqual({
      settings: { color: '+3' },
      flags: [],
      unread: ['Highlight tone: -15 — outside -2 to +4'],
    });
  });

  it('when a Fujifilm number is off its step, it must be handed back, and a half step for tones must be filled in', () => {
    const { settings, unread } = parseRecipeText(
      'fujifilm',
      'Color: +1.5\nShadow: -1.5\nWB Shift: R+10 B-9',
    );
    expect(settings).toEqual({ shadow: '-1.5', wbShiftB: '-9' });
    expect(unread).toEqual([
      'Color: +1.5 — not in whole steps',
      'WB shift R: +10 — outside -9 to +9',
    ]);
  });

  it('when a Fujifilm value is not a number, it must be handed back rather than filled in', () => {
    expect(parseRecipeText('fujifilm', 'Highlight: -1 to +1')).toEqual({
      settings: {},
      flags: [],
      unread: ['Highlight tone: -1 to +1 — not a number'],
    });
  });

  it('when words follow a number setting, it must keep the number and hand back the words', () => {
    const { settings, unread } = parseRecipeText(
      'fujifilm',
      'Classic Neg. Highlight -1 Color +2 ISO up to 3200 Great for sunny days',
    );
    expect(settings).toMatchObject({ highlight: '-1', color: '+2' });
    expect(unread).toEqual(['ISO up to 3200 Great for sunny days']);
    expect(parseRecipeText('ricoh', 'Saturation: +1 great for portraits')).toEqual({
      settings: { saturation: '+1' },
      flags: [],
      unread: ['great for portraits'],
    });
  });

  it('when words follow a number written with a decimal comma, it must keep the number the plain way', () => {
    expect(parseRecipeText('fujifilm', 'Highlight: -1,5 soft')).toEqual({
      settings: { highlight: '-1.5' },
      flags: [],
      unread: ['soft'],
    });
  });

  it('when a number setting is given as a choice, it must hand back the whole value', () => {
    expect(parseRecipeText('fujifilm', 'Color: +1 or +2').unread).toEqual([
      'Color: +1 or +2 — not a number',
    ]);
  });

  it('when a number setting is given as a range in words, it must hand back the whole value', () => {
    expect(parseRecipeText('fujifilm', 'Color: +1 through +2\nShadow: -1 up to +1')).toEqual({
      settings: {},
      flags: [],
      unread: ['Color: +1 through +2 — not a number', 'Shadow tone: -1 up to +1 — not a number'],
    });
  });

  it('when a number setting is given as a comparison, it must hand back the whole value', () => {
    expect(parseRecipeText('fujifilm', 'Color: +1 versus +2\nShadow: -1 up through +1')).toEqual({
      settings: {},
      flags: [],
      unread: [
        'Color: +1 versus +2 — not a number',
        'Shadow tone: -1 up through +1 — not a number',
      ],
    });
  });

  it('when a refused value is followed by one the form can hold, it must fill in the later value', () => {
    expect(parseRecipeText('fujifilm', 'Shadow: +5\nShadow: +1')).toEqual({
      settings: { shadow: '+1' },
      flags: [],
      unread: ['Shadow tone: +5 — outside -2 to +4'],
    });
  });

  it('when a line holds one setting the form can hold and one it cannot, it must fill the one and hand back the other', () => {
    expect(parseRecipeText('fujifilm', 'Highlight: -1  Shadow: +5')).toEqual({
      settings: { highlight: '-1' },
      flags: [],
      unread: ['Shadow tone: +5 — outside -2 to +4'],
    });
  });

  it('when a white balance, temperature or dynamic range is not on the camera menu, it must be handed back', () => {
    expect(
      parseRecipeText('fujifilm', 'White balance: 12000K\nDynamic range: DR-P weak').unread,
    ).toEqual([
      'White balance: 12000K — outside 2500 to 10000 K',
      'Dynamic range: DR-P weak — not one of Auto, DR100, DR200, DR400',
    ]);
    expect(parseRecipeText('fujifilm', 'White balance: 5655K').unread).toEqual([
      'White balance: 5655K — not in 10 K steps',
    ]);
  });

  it('when the system has a typed form, it must fill in any number as written', () => {
    expect(parseRecipeText('canon', 'Saturation: +9')).toEqual({
      settings: { saturation: '+9' },
      flags: [],
      unread: [],
    });
  });

  it('when a setting is given again with another value, it must keep the first and report the other', () => {
    expect(parseRecipeText('fujifilm', 'Color: +3\nClarity: -2\nColor: +1')).toEqual({
      settings: { color: '+3', clarity: '-2' },
      flags: [{ key: 'color', kind: 'repeat', from: '+1', to: '+3' }],
      unread: [],
    });
  });

  it('when a setting is given again with the same value, it must report nothing', () => {
    expect(parseRecipeText('fujifilm', 'Tone Curve: H-1 S+2\nHighlight: -1').flags).toEqual([]);
  });

  it('when a white balance preset is misspelled, it must fill the preset and flag it', () => {
    expect(parseRecipeText('fujifilm', 'White Balance: Daylihgt, R+2 B-4')).toEqual({
      settings: { wbShiftR: '+2', wbShiftB: '-4', whiteBalance: 'Daylight' },
      flags: [{ key: 'whiteBalance', kind: 'value', from: 'Daylihgt', to: 'Daylight' }],
      unread: [],
    });
  });

  it('when a white balance is not a preset, it must be kept exactly as written', () => {
    const read = (text: string) => parseRecipeText('fujifilm', text);
    expect(read('White Balance: 5600K').settings.whiteBalance).toBe('5600K');
    expect(read('White Balance: Custom 1').flags).toEqual([]);
  });

  it('when a misspelled name has no colon but a value plainly follows, it must be read', () => {
    expect(parseRecipeText('fujifilm', 'Hightlight -1\nColr Chrome Effect Strong')).toEqual({
      settings: { highlight: '-1', colorChrome: 'Strong' },
      flags: [
        { key: 'highlight', kind: 'label', from: 'Hightlight', to: '-1' },
        { key: 'colorChrome', kind: 'label', from: 'Colr Chrome Effect', to: 'Strong' },
      ],
      unread: [],
    });
  });

  it('when a misspelled name without a colon follows a value mid-line, it must be read and flagged', () => {
    expect(parseRecipeText('fujifilm', 'Classic Neg. Hightlight -1 Shadow +1')).toEqual({
      settings: { simulation: 'Classic Neg.', highlight: '-1', shadow: '+1' },
      flags: [{ key: 'highlight', kind: 'label', from: 'Hightlight', to: '-1' }],
      unread: [],
    });
    expect(parseRecipeText('fujifilm', 'Highlight -1, Shadw +1, Colr +2').flags).toEqual([
      { key: 'shadow', kind: 'label', from: 'Shadw', to: '+1' },
      { key: 'color', kind: 'label', from: 'Colr', to: '+2' },
    ]);
    expect(parseRecipeText('ricoh', 'Saturation +1 Hue -2 Contrst +1').settings).toEqual({
      saturation: '+1',
      hue: '-2',
      contrast: '+1',
    });
  });

  it('when a name spelled right follows a value mid-line, it must be read as written', () => {
    expect(parseRecipeText('fujifilm', 'Highlight -1 Color +1 DR400')).toEqual({
      settings: { highlight: '-1', color: '+1', dynamicRange: 'DR400' },
      flags: [],
      unread: [],
    });
    expect(parseRecipeText('fujifilm', 'Highlight -1 Colr +1 DR400').settings).toEqual({
      highlight: '-1',
      color: '+1',
      dynamicRange: 'DR400',
    });
  });

  it('when a misspelled name opens a line and another setting follows its value, both must be read', () => {
    expect(parseRecipeText('fujifilm', 'Colr +1 DR400')).toEqual({
      settings: { color: '+1', dynamicRange: 'DR400' },
      flags: [{ key: 'color', kind: 'label', from: 'Colr', to: '+1' }],
      unread: [],
    });
  });

  it('when a mid-line misspelled name is later given spelled right, the stated value must win', () => {
    expect(parseRecipeText('fujifilm', 'Highlight -1 Clarty +1 Clarity +2')).toEqual({
      settings: { highlight: '-1', clarity: '+2' },
      flags: [],
      unread: [],
    });
  });

  it('when a named setting comes before a mid-line misspelled name, it must still be read', () => {
    expect(parseRecipeText('fujifilm', 'Film Simulation Classic Neg. Hightlight -1')).toEqual({
      settings: { simulation: 'Classic Neg.', highlight: '-1' },
      flags: [{ key: 'highlight', kind: 'label', from: 'Hightlight', to: '-1' }],
      unread: [],
    });
  });

  it('when a misspelled name follows a white balance shift, its value must not be read as a shift', () => {
    expect(parseRecipeText('fujifilm', 'WB Auto R+3 B-5 Hightlight -1')).toEqual({
      settings: { whiteBalance: 'Auto', wbShiftR: '+3', wbShiftB: '-5', highlight: '-1' },
      flags: [{ key: 'highlight', kind: 'label', from: 'Hightlight', to: '-1' }],
      unread: [],
    });
  });

  it('when a name-like word after a value starts a sentence, it must not be taken for a setting', () => {
    const { settings, flags } = parseRecipeText(
      'fujifilm',
      'DR200 Sharpen 2 stops less if you like it soft',
    );
    expect(settings.sharpness).toBeUndefined();
    expect(flags).toEqual([]);
  });

  it('when a misspelled name stands between separators, the separator must not be taken into it', () => {
    expect(parseRecipeText('fujifilm', 'Grain Off | CCFXB Weak | Color -3').flags).toEqual([
      { key: 'colorChromeFxBlue', kind: 'label', from: 'CCFXB', to: 'Weak' },
    ]);
  });

  it('when a misspelled name is followed by more of its value, all of it must be read', () => {
    expect(parseRecipeText('fujifilm', 'Highlight -1 Whte Balance Auto R+3 B-5').settings).toEqual({
      highlight: '-1',
      whiteBalance: 'Auto',
      wbShiftR: '+3',
      wbShiftB: '-5',
    });
    expect(
      parseRecipeText('fujifilm', 'Highlight -1 Clr Chrome Effect Strong Shadow +1').flags,
    ).toEqual([{ key: 'colorChrome', kind: 'label', from: 'Clr Chrome Effect', to: 'Strong' }]);
  });

  it('when it is unclear which words of a misspelled name are the name, nothing must be guessed', () => {
    // "WC" belongs to the value, but the name without it is not followed by a value either.
    expect(parseRecipeText('fujifilm', 'Acros Mnochromatic Color WC +2 MG -1')).toEqual({
      settings: {},
      flags: [],
      unread: ['Acros Mnochromatic Color WC +2 MG -1'],
    });
  });

  it('when a name-like word mid-line does not follow a value, it must not be taken for a setting', () => {
    const { settings, flags } = parseRecipeText(
      'fujifilm',
      'Highlight -1 Shadow +1 and the colr +2 is nice',
    );
    expect(settings.color).toBeUndefined();
    expect(flags).toEqual([]);
  });

  it('when a line without a colon is prose, it must not be taken for a misspelled name', () => {
    expect(parseRecipeText('fujifilm', 'Shadowy alley at 5 pm\nColors of autumn').settings).toEqual(
      {},
    );
  });

  it('when a guessed setting is later stated outright, the stated value must win unflagged', () => {
    const { settings, flags } = parseRecipeText('fujifilm', 'Astral\nFilm Simulation: Velvia');
    expect(settings.simulation).toBe('Velvia / Vivid');
    expect(flags).toEqual([]);
  });

  it('when a long line of prose resembles nothing exactly, it must not be guessed at', () => {
    const { settings } = parseRecipeText('fujifilm', 'Classic chrom tones for an overcast day');
    expect(settings).toEqual({});
  });

  it('when a short unknown name is near no label, it must stay unread', () => {
    expect(parseRecipeText('fujifilm', 'Lens: XF 23mm\nISO: 400').settings).toEqual({});
  });

  it('when words of a listed value are left over, they must be handed back with their signs', () => {
    expect(parseRecipeText('fujifilm', 'Grain: Strong, Tiny +1').unread).toEqual(['Tiny +1']);
  });

  it('when only punctuation is left over from a listed value, nothing must be handed back', () => {
    expect(parseRecipeText('fujifilm', 'Grain: Strong.\nGrain size: (Small)').unread).toEqual([]);
  });

  it('when a misspelled name follows a value on the same line, it must not swallow the value', () => {
    const { settings } = parseRecipeText('fujifilm', 'Grain Effect: Strong Small Colr: +3');
    expect(settings).toEqual({ grainStrength: 'Strong', grainSize: 'Small', color: '+3' });
  });

  it('when a range is written loosely under its label, it must be read as that range, unflagged', () => {
    expect(parseRecipeText('fujifilm', 'Dynamic Range: 400%')).toEqual({
      settings: { dynamicRange: 'DR400' },
      flags: [],
      unread: [],
    });
  });

  it("when another system has a misspelled label, it must guess among that system's labels", () => {
    const { settings, flags } = parseRecipeText('ricoh', 'Saturaton: +2');
    expect(settings).toEqual({ saturation: '+2' });
    expect(flags).toEqual([{ key: 'saturation', kind: 'label', from: 'Saturaton', to: '+2' }]);
  });

  it('when full-width characters are pasted, it must read them as their plain forms', () => {
    expect(parseRecipeText('fujifilm', 'Highlight\uFF1A\uFF0B\uFF11').settings).toEqual({
      highlight: '+1',
    });
  });
});

describe('parseRecipeText (loose ways of writing)', () => {
  const read = (text: string) => parseRecipeText('fujifilm', text);

  it('when setting names are abbreviated, it must read them as the full names', () => {
    expect(
      read('DR: 400\nSharp: -2\nHL: -1  SH: +2\nCCE: Strong\nCC FX Blue: Weak\nEV: +1/3'),
    ).toEqual({
      settings: {
        dynamicRange: 'DR400',
        sharpness: '-2',
        highlight: '-1',
        shadow: '+2',
        colorChrome: 'Strong',
        colorChromeFxBlue: 'Weak',
        exposureCompensation: '+1/3',
      },
      flags: [],
      unread: [],
    });
  });

  it('when the abbreviated range names no range, it must leave the line unread', () => {
    expect(read('DR-P: Strong').settings).toEqual({});
    expect(read('DR40')).toMatchObject({
      settings: { dynamicRange: 'DR400' },
      flags: [{ key: 'dynamicRange', kind: 'value', from: 'DR40', to: 'DR400' }],
    });
  });

  it('when a remark follows the simulation name, it must take the name and report the remark', () => {
    expect(read('Film Simulation: Classic Chrome (base look)')).toEqual({
      settings: { simulation: 'Classic Chrome' },
      flags: [],
      unread: ['(base look)'],
    });
  });

  it('when a number is written with a gap or a decimal comma, it must be written plainly', () => {
    expect(read('Color: + 3\nHighlight: -1,5\nWB Shift: R + 2, B - 4')).toEqual({
      settings: { color: '+3', highlight: '-1.5', wbShiftR: '+2', wbShiftB: '-4' },
      flags: [],
      unread: [],
    });
  });

  it('when a value that is not wholly a number has a gap, it must be left as written', () => {
    expect(read('Exposure Compensation: + 1/3 to + 2/3').settings.exposureCompensation).toBe(
      '+ 1/3 to + 2/3',
    );
  });

  it('when a number has a letter where a digit belongs, it must be handed back with the number it may be, not fixed', () => {
    expect(read('Highlight: -l\nColor: +O')).toEqual({
      settings: {},
      flags: [],
      unread: ['Highlight tone: -l — may be -1', 'Color: +O — may be +0'],
    });
  });

  it('when a level is given in other words, it must fill the matching step and flag it', () => {
    expect(read('Grain Effect: Low, Coarse\nColor Chrome Effect: High')).toEqual({
      settings: { grainStrength: 'Weak', grainSize: 'Large', colorChrome: 'Strong' },
      flags: [
        { key: 'grainStrength', kind: 'value', from: 'Low', to: 'Weak' },
        { key: 'grainSize', kind: 'value', from: 'Coarse', to: 'Large' },
        { key: 'colorChrome', kind: 'value', from: 'High', to: 'Strong' },
      ],
      unread: [],
    });
  });

  it('when a name opens a sentence instead of a setting, it must not take the sentence as its value', () => {
    const prose =
      'Noise is fine here\nExposure triangle basics\nColor grading notes\nFilm stock I love';
    expect(read(prose)).toEqual({ settings: {}, flags: [], unread: prose.split('\n') });
  });

  it('when a name without a colon is followed by a value, it must still be read', () => {
    expect(read('Noise -4\nWhite Balance Daylight\nWB 5600K\nSharp + 1').settings).toEqual({
      noiseReduction: '-4',
      whiteBalance: 'Daylight',
      sharpness: '+1',
    });
  });

  it('when a level is given as none, it must read Off without a flag', () => {
    expect(read('Grain Effect: None')).toEqual({
      settings: { grainStrength: 'Off' },
      flags: [],
      unread: [],
    });
  });
});

describe('parseRecipeText (parts of a value it cannot use)', () => {
  const read = (text: string) => parseRecipeText('fujifilm', text);

  it('when one part of a paired value is unknown, it must fill the known part and report the other', () => {
    expect(read('Grain Effect: Strong, Tiny')).toEqual({
      settings: { grainStrength: 'Strong' },
      flags: [],
      unread: ['Tiny'],
    });
  });

  it('when every part of a paired value is known, it must report nothing', () => {
    expect(read('Grain Effect: Weak / Large').unread).toEqual([]);
  });

  it('when a setting on a shared line has a value it cannot use, it must report that setting', () => {
    expect(read('Color: +3  Grain Effect: Tiny  Film Simulation: Kodachrome 64')).toEqual({
      settings: { color: '+3' },
      flags: [],
      unread: ['Grain Effect: Tiny', 'Film Simulation: Kodachrome 64'],
    });
  });
});

describe('parseRecipeText (other systems)', () => {
  it('when fields share a name apart from a bracketed remark, each must get its own value', () => {
    const text = 'Contrast: +2\nContrast (highlight): -1\nContrast (shadow): +3';
    expect(parseRecipeText('ricoh', text).settings).toEqual({
      contrast: '+2',
      contrastHighlight: '-1',
      contrastShadow: '+3',
    });
  });

  it('when a field label carries a long dash, it must be read with a dash or a hyphen', () => {
    expect(parseRecipeText('canon', 'Sharpness — strength: 4').settings).toEqual({
      sharpness: '4',
    });
    expect(parseRecipeText('canon', 'Sharpness - fineness: 2').settings).toEqual({
      sharpnessFineness: '2',
    });
  });

  it('when a line uses a field label of that system, it must fill that field', () => {
    expect(
      parseRecipeText('ricoh', 'Image control: Positive Film\nSaturation: +2').settings,
    ).toEqual({ simulation: 'Positive Film', saturation: '+2' });
  });

  it('when a Fujifilm-only wording is pasted into another system, it must not be mapped', () => {
    expect(parseRecipeText('ricoh', 'Color Chrome FX Blue: Strong').settings).toEqual({});
  });
});

describe('parseRecipeText (typed by hand, without colons)', () => {
  const read = (text: string) => parseRecipeText('fujifilm', text);

  it.each(['wb r+3 b-5', 'WB R+3 B-5', 'wb shift r+3 b-5', 'wb b-5 r+3', 'r+3 b-5', 'R+3, B-5'])(
    'when the shift is written "%s", it must fill both axes',
    text => {
      expect(read(text)).toEqual({
        settings: { wbShiftR: '+3', wbShiftB: '-5' },
        flags: [],
        unread: [],
      });
    },
  );

  it('when only one axis follows the name, it must fill that one and invent no other', () => {
    expect(read('wb r+3').settings).toEqual({ wbShiftR: '+3' });
  });

  it('when a shift does not say which axis is which, it must be handed back, not guessed', () => {
    expect(read('wb auto +3 -5')).toEqual({
      settings: { whiteBalance: 'Auto' },
      flags: [],
      unread: ['WB shift: +3 -5 — not clear which is R and which is B'],
    });
  });

  it('when a whole recipe is on one line, it must read every setting', () => {
    expect(
      read('classic neg dr400 wb auto r+3 b-5 hl-1 sh+2 color +3 nr-4 grain weak small cc strong'),
    ).toEqual({
      settings: {
        simulation: 'Classic Neg.',
        dynamicRange: 'DR400',
        whiteBalance: 'Auto',
        wbShiftR: '+3',
        wbShiftB: '-5',
        highlight: '-1',
        shadow: '+2',
        color: '+3',
        noiseReduction: '-4',
        grainStrength: 'Weak',
        grainSize: 'Small',
        colorChrome: 'Strong',
      },
      flags: [],
      unread: [],
    });
  });

  it('when a name is followed by its value and nothing else, it must not report the name as unread', () => {
    expect(read('Dynamic Range: DR400').unread).toEqual([]);
  });

  it('when a temperature has no K or is named, it must be stored as a temperature', () => {
    for (const text of ['wb 5600', 'wb 5600k', 'wb kelvin 5600', '5600K', 'WB: 5600 K'])
      expect(read(text).settings).toEqual({ whiteBalance: '5600K' });
  });

  it('when a setting word with a number sits in prose, it must not be read', () => {
    const prose = ['Shot 3 rolls with the shadow 2 stops under', 'My Canon R5 and an XF 23', 'r5'];
    expect(read(prose.join('\n'))).toEqual({ settings: {}, flags: [], unread: prose });
  });

  it('when D-Range Priority is abbreviated, it must not be taken for a dynamic range', () => {
    expect(read('dr-p auto').settings).toEqual({});
  });

  it('when rows of a table are pasted, it must read them as settings', () => {
    expect(read('| Highlight | -1 |\n| **Shadow** | +2 |\nColor\t+3').settings).toEqual({
      highlight: '-1',
      shadow: '+2',
      color: '+3',
    });
  });

  it('when a copied recipe is named like a simulation, the stated simulation must win', () => {
    expect(read('Velvia\nFujifilm\nFilm simulation: Classic Chrome')).toEqual({
      settings: { simulation: 'Classic Chrome' },
      flags: [],
      unread: ['Fujifilm'],
    });
  });
});

describe('betterSystem', () => {
  const RICOH = 'Effect: Positive Film\nSaturation: +3\nHue: -1\nHigh/Low Key: -2\nContrast: -2';

  it('when a Ricoh recipe is read as Fujifilm, it must suggest Ricoh, and the other way round', () => {
    expect(betterSystem('fujifilm', RICOH)).toBe('ricoh');
    expect(betterSystem('ricoh', 'classic neg dr400 wb auto r+3 b-5')).toBe('fujifilm');
  });

  it('when the text fits the chosen system, or fits none, it must suggest nothing', () => {
    expect(betterSystem('ricoh', RICOH)).toBeUndefined();
    expect(betterSystem('fujifilm', 'Sharpness: -1\nClarity: -2')).toBeUndefined();
    expect(betterSystem('fujifilm', 'A walk in the rain')).toBeUndefined();
  });

  it('when a line names a system, as copied recipes do, it must go by that', () => {
    expect(betterSystem('fujifilm', 'Street\nCanon\nContrast: +1')).toBe('canon');
    expect(betterSystem('canon', 'Street\nCanon\nContrast: +1')).toBeUndefined();
  });
});

describe('matchSimulation', () => {
  it('when given a common spelling, it must return the name the form lists', () => {
    expect(matchSimulation('Classic Negative')).toBe('Classic Neg.');
    expect(matchSimulation('ACROS+R')).toBe('ACROS + R');
    expect(matchSimulation('Eterna')).toBe('ETERNA / Cinema');
  });

  it('when the text names no simulation, it must return undefined', () => {
    expect(matchSimulation('Portra 400')).toBeUndefined();
  });
});

describe('parseRecipeText (settings on one line)', () => {
  it('when a named white balance is followed by another setting, it must keep both', () => {
    expect(parseRecipeText('fujifilm', 'classic neg wb daylight r+3 b-5 hl-1')).toEqual({
      settings: {
        simulation: 'Classic Neg.',
        wbShiftR: '+3',
        wbShiftB: '-5',
        whiteBalance: 'Daylight',
        highlight: '-1',
      },
      flags: [],
      unread: [],
    });
  });

  it('when a value between two settings is not known, it must be reported', () => {
    const { settings, unread } = parseRecipeText('fujifilm', 'classic neg wb foggy r+3 hl-1');
    expect(settings).toEqual({ simulation: 'Classic Neg.', highlight: '-1' });
    expect(unread).toEqual(['wb foggy r+3']);
  });
});
