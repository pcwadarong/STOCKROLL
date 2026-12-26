import { describe, expect, it } from 'vitest';

import {
  cleanInstagram,
  DEFAULT_PROFILE_STYLE,
  inProfileOrder,
  moveInOrder,
  moveToIndex,
  parseProfileStyle,
  PROFILE_LIMITS,
  profileColors,
  switchId,
  wallPhotos,
} from './profile-style';

describe('parseProfileStyle', () => {
  it('when nothing is stored, it must return the default style', () => {
    expect(parseProfileStyle(null)).toEqual(DEFAULT_PROFILE_STYLE);
  });

  it('when the stored style is valid, it must keep every field', () => {
    const stored = {
      background: '#d8d7d3',
      accent: '#141414',
      nameType: 'plain',
      opening: 'photo',
      cover: 'r2',
      name: 'Chaewon',
      intro: 'Film and a small camera.',
      middle: 'Winter, mostly by the water',
      closing: 'Thanks for looking.',
      lineType: 'plain',
      lineSize: 'l',
      spacing: 'wide',
      photos: 'single',
      menu: 'swipe',
      order: ['r2', 'r1'],
      hidden: ['r3'],
      shownSettings: ['r1'],
      photoOrder: ['r1', 'r2'],
      hiddenPhotos: ['r4'],
      instagram: 'chaewon.film',
    };
    expect(parseProfileStyle(stored)).toEqual(stored);
  });

  it('when a field is not recognized, it must fall back for that field only', () => {
    const parsed = parseProfileStyle({ background: 'red', menu: 'grid', name: 'Haru', order: 3 });
    expect(parsed).toEqual({ ...DEFAULT_PROFILE_STYLE, name: 'Haru' });
  });

  it('when text is longer than its limit, it must be cut to the limit', () => {
    const parsed = parseProfileStyle({ intro: 'a'.repeat(500) });
    expect(parsed.intro).toHaveLength(PROFILE_LIMITS.intro);
  });

  it('when text at its limit ends in an emoji, it must keep the emoji whole', () => {
    const name = `${'a'.repeat(PROFILE_LIMITS.name - 1)}📷`;
    expect(parseProfileStyle({ name }).name).toBe(name);
    expect(parseProfileStyle({ name: `${name}b` }).name).toBe(name);
  });

  it('when a list of ids holds repeats or non-text, it must keep each id once', () => {
    expect(parseProfileStyle({ order: ['a', 'a', 2, '', 'b'] }).order).toEqual(['a', 'b']);
  });
});

describe('cleanInstagram', () => {
  it('when a handle is typed with an @ and spaces, it must keep only the user name', () => {
    expect(cleanInstagram(' @chaewon.film ')).toBe('chaewon.film');
  });

  it('when the text holds characters a user name cannot have, it must drop them', () => {
    expect(cleanInstagram('haru/roll?x=1')).toBe('harurollx1');
  });
});

describe('profileColors', () => {
  it('when the page is light, it must use dark text', () => {
    expect(profileColors({ background: '#f4efe3', accent: '#8e211e' }).ink).toBe('#141414');
  });

  it('when the page is dark, it must use light text', () => {
    expect(profileColors({ background: '#141414', accent: '#d2452a' }).ink).toBe('#f4efe3');
  });

  it('when the accent reads on the page, it must keep the accent', () => {
    const colors = profileColors({ background: '#f4efe3', accent: '#8e211e' });
    expect(colors).toMatchObject({ accent: '#8e211e', accentFallback: false });
  });

  it('when the accent is too close to the page, it must fall back to the text color', () => {
    const colors = profileColors({ background: '#8e211e', accent: '#8e211e' });
    expect(colors.accent).toBe(colors.ink);
    expect(colors.accentFallback).toBe(true);
  });
});

describe('inProfileOrder', () => {
  const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];

  it('when ids are in the order, it must put them first in that order', () => {
    expect(inProfileOrder(items, ['c', 'a']).map(item => item.id)).toEqual(['c', 'a', 'b', 'd']);
  });

  it('when the order names an id that no longer exists, it must skip it', () => {
    expect(inProfileOrder(items, ['x', 'd']).map(item => item.id)).toEqual(['d', 'a', 'b', 'c']);
  });
});

describe('moveInOrder', () => {
  it('when an item moves up, it must swap places with the one above', () => {
    expect(moveInOrder(['a', 'b', 'c'], 'c', -1)).toEqual(['a', 'c', 'b']);
  });

  it('when the item is already first, it must leave the order as it is', () => {
    expect(moveInOrder(['a', 'b'], 'a', -1)).toEqual(['a', 'b']);
  });
});

describe('switchId', () => {
  it('when switched on twice, it must hold the id once', () => {
    expect(switchId(switchId([], 'a', true), 'a', true)).toEqual(['a']);
  });

  it('when switched off, it must take the id out', () => {
    expect(switchId(['a', 'b'], 'a', false)).toEqual(['b']);
  });
});

describe('wallPhotos', () => {
  const photos = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];

  it('when photos have their own order, it must follow it apart from the recipe order', () => {
    const style = { photoOrder: ['c', 'a'], hiddenPhotos: [] };
    expect(wallPhotos(photos, style).map(photo => photo.id)).toEqual(['c', 'a', 'b']);
  });

  it('when a photo is left off, it must skip it and keep the rest in order', () => {
    const style = { photoOrder: ['c'], hiddenPhotos: ['a'] };
    expect(wallPhotos(photos, style).map(photo => photo.id)).toEqual(['c', 'b']);
  });
});

describe('moveToIndex', () => {
  it('when an item is dragged down, it must land at the new place and the rest close up', () => {
    expect(moveToIndex(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
  });

  it('when an item is dragged up, it must land before the item that was there', () => {
    expect(moveToIndex(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c']);
  });

  it('when an index is out of range, it must leave the order as it is', () => {
    expect(moveToIndex(['a', 'b'], 0, 5)).toEqual(['a', 'b']);
  });
});
