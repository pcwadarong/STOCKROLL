import { describe, expect, it } from 'vitest';

import { FUJI_PHOTO_FIELDS, parseFujiMakerNote } from './fuji-maker-note';
import { SYSTEMS } from './systems';

const SIZES = { B: 1, H: 2, b: 1, i: 4 } as const;
const TYPES = { B: 1, H: 3, b: 6, i: 9 } as const;
type Entry = [tag: number, type: keyof typeof SIZES, ...values: number[]];

/** Builds a maker note the way the camera lays one out. */
const noteOf = (...entries: Entry[]) => {
  const start = 12;
  const tail = start + 2 + entries.length * 12 + 4;
  const bytes = new Uint8Array(tail + entries.length * 8);
  const view = new DataView(bytes.buffer);
  bytes.set(new TextEncoder().encode('FUJIFILM'));
  view.setUint32(8, start, true);
  view.setUint16(start, entries.length, true);
  entries.forEach(([tag, type, ...values], index) => {
    const at = start + 2 + index * 12;
    const size = SIZES[type];
    view.setUint16(at, tag, true);
    view.setUint16(at + 2, TYPES[type], true);
    view.setUint32(at + 4, values.length, true);
    const far = tail + index * 8;
    const inside = size * values.length <= 4;
    if (!inside) view.setUint32(at + 8, far, true);
    values.forEach((value, offset) => {
      const to = (inside ? at + 8 : far) + offset * size;
      if (size === 1) view.setInt8(to, value);
      else if (size === 2) view.setUint16(to, value, true);
      else view.setInt32(to, value, true);
    });
  });
  return bytes;
};
const read = (...entries: Entry[]) => parseFujiMakerNote(noteOf(...entries));

describe('parseFujiMakerNote', () => {
  it('when given the codes of a real X-T50 photo, it must return the recipe it was shot with', () => {
    const { settings, unread } = read(
      [0x1001, 'H', 2],
      [0x1002, 'H', 0],
      [0x1003, 'H', 0xe0],
      [0x100a, 'i', 20, -60],
      [0x100e, 'H', 0x2e0],
      [0x100f, 'i', 0],
      [0x1040, 'i', 24],
      [0x1041, 'i', 16],
      [0x1047, 'i', 64],
      [0x1048, 'i', 64],
      [0x104c, 'H', 32],
      [0x104e, 'i', 32],
      [0x1400, 'H', 1],
      [0x1401, 'H', 0x800],
      [0x1402, 'H', 1],
      [0x1403, 'H', 400],
    );
    expect(settings).toEqual({
      simulation: 'Classic Neg.',
      grainStrength: 'Strong',
      grainSize: 'Large',
      colorChrome: 'Strong',
      colorChromeFxBlue: 'Weak',
      whiteBalance: 'Auto',
      wbShiftR: '+1',
      wbShiftB: '-3',
      dynamicRange: 'DR400',
      highlight: '-1',
      shadow: '-1.5',
      color: '+4',
      sharpness: '-2',
      noiseReduction: '-4',
      clarity: '0',
    });
    expect(unread).toEqual([]);
  });

  it('when a photo is monochrome, it must name the simulation and leave the color unset', () => {
    const { settings } = read([0x1003, 'H', 0x503], [0x1049, 'b', 0], [0x104b, 'b', -2]);
    expect(settings).toEqual({ simulation: 'ACROS + G', monochromeColor: 'WC 0 / MG -2' });
  });

  it('when a tone is above zero, it must turn the stored sign around', () => {
    const { settings } = read([0x1040, 'i', -32], [0x1041, 'i', -24]);
    expect(settings).toEqual({ highlight: '+1.5', shadow: '+2' });
  });

  it('when the clarity is not zero, it must read it from thousandths with its sign', () => {
    expect(read([0x100f, 'i', 2000]).settings).toEqual({ clarity: '+2' });
    expect(read([0x100f, 'i', -5000]).settings).toEqual({ clarity: '-5' });
  });

  it('when the white balance is a color temperature, it must give the kelvin', () => {
    const { settings } = read([0x1002, 'H', 0xff0], [0x1005, 'H', 5600]);
    expect(settings).toEqual({ whiteBalance: '5600K' });
  });

  it('when the color temperature is missing, it must report it and not fill one in', () => {
    const { settings, unread } = read([0x1002, 'H', 0xff0]);
    expect(settings).toEqual({});
    expect(unread).toHaveLength(1);
  });

  it('when an older camera stores the shift as it is, it must not divide it', () => {
    expect(read([0x100a, 'i', 3, -5]).settings).toEqual({ wbShiftR: '+3', wbShiftB: '-5' });
  });

  it('when one axis of a newer shift is zero, it must still divide the other', () => {
    expect(read([0x100a, 'i', 0, 180]).settings).toEqual({ wbShiftR: '0', wbShiftB: '+9' });
  });

  it('when Auto picked the dynamic range, it must record Auto and not what was picked', () => {
    expect(read([0x1402, 'H', 0], [0x140b, 'H', 200]).settings).toEqual({ dynamicRange: 'Auto' });
  });

  it('when D-Range Priority was fixed, it must give its strength', () => {
    expect(read([0x1443, 'H', 1], [0x1445, 'H', 2]).settings).toEqual({ toneCurve: 'Strong' });
  });

  it('when the grain is off, it must not give a size', () => {
    expect(read([0x1047, 'i', 0], [0x104c, 'H', 0]).settings).toEqual({ grainStrength: 'Off' });
  });

  it('when the grain is small, it must read the strengths written for it', () => {
    expect(read([0x1047, 'i', 48], [0x104c, 'H', 16]).settings).toEqual({
      grainStrength: 'Strong',
      grainSize: 'Small',
    });
  });

  it('when a code is not known, it must leave the field out and say so', () => {
    const { settings, unread } = read([0x1401, 'H', 0xc00], [0x1001, 'H', 0x77]);
    expect(settings).toEqual({});
    expect(unread).toEqual([
      'Film simulation: code 0xc00 — not a value this app knows',
      'Sharpness: code 0x77 — not a value this app knows',
    ]);
  });

  it('when a value is off the scale of the form, it must leave the field out and say so', () => {
    const { settings, unread } = read([0x1040, 'i', -128], [0x100a, 'i', 30, 0]);
    expect(settings).toEqual({ wbShiftB: '0' });
    expect(unread).toHaveLength(2);
  });

  it('when a setting is missing from the file, it must stay absent', () => {
    expect(read([0x1001, 'H', 3]).settings).toEqual({ sharpness: '0' });
  });

  it('when the maker note is not Fujifilm’s or is cut short, it must not throw or invent', () => {
    const nothing = { settings: {}, flags: [], unread: [] };
    expect(parseFujiMakerNote(new Uint8Array())).toEqual(nothing);
    expect(parseFujiMakerNote(new TextEncoder().encode('Nikon and more text'))).toEqual(nothing);
    const whole = noteOf([0x1401, 'H', 0x600], [0x100a, 'i', 20, -60]);
    for (let length = 0; length < whole.length; length += 1) {
      const { settings, unread } = parseFujiMakerNote(whole.slice(0, length));
      expect(unread).toEqual([]);
      for (const [key, value] of Object.entries(settings))
        expect(value).toBe({ simulation: 'Classic Chrome', wbShiftR: '+1', wbShiftB: '-3' }[key]);
    }
  });

  it('when the bytes sit inside a larger buffer, it must read from where they start', () => {
    const note = noteOf([0x1401, 'H', 0x600]);
    const larger = new Uint8Array(note.length + 5);
    larger.set(note, 5);
    expect(parseFujiMakerNote(larger.subarray(5)).settings).toEqual({
      simulation: 'Classic Chrome',
    });
  });
});

describe('FUJI_PHOTO_FIELDS', () => {
  it('when listed, it must hold every Fujifilm field except the ones about one shot or slot', () => {
    const rest = SYSTEMS.fujifilm.fields
      .map(field => field.key)
      .filter(key => !FUJI_PHOTO_FIELDS.includes(key));
    expect(rest).toEqual(['exposureCompensation', 'customSlot']);
  });
});
