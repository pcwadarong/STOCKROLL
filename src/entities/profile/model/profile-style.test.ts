import { describe, expect, it } from 'vitest';

import { TEXT_BLOCK_LIMIT } from './profile-blocks';
import {
  cleanInstagram,
  DEFAULT_PROFILE_STYLE,
  moveToIndex,
  parseProfileStyle,
  PROFILE_LIMITS,
  profileColors,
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
      lineType: 'plain',
      spacing: 'wide',
      photos: 'single',
      menu: 'swipe',
      blocks: [
        { kind: 'recipe', id: 'r2', show: 'settings' },
        { kind: 'text', id: 't1', text: 'Winter, mostly by the water', size: 'l' },
        { kind: 'recipe', id: 'r1', show: 'photo' },
      ],
      instagram: 'chaewon.film',
    };
    expect(parseProfileStyle(stored)).toEqual(stored);
  });

  it('when a field is not recognized, it must fall back for that field only', () => {
    const parsed = parseProfileStyle({ background: 'red', menu: 'grid', name: 'Haru', blocks: 3 });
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

  it('when the page was never set up, it must leave the blocks unset', () => {
    expect(parseProfileStyle({ name: 'Haru' }).blocks).toBeNull();
  });

  it('when blocks repeat an id or are not whole, it must keep each whole block once', () => {
    const blocks = parseProfileStyle({
      blocks: [
        { kind: 'recipe', id: 'a', show: 'photo' },
        { kind: 'recipe', id: 'a', show: 'settings' },
        { kind: 'recipe', show: 'photo' },
        { kind: 'video', id: 'v' },
        'b',
      ],
    }).blocks;
    expect(blocks).toEqual([{ kind: 'recipe', id: 'a', show: 'photo' }]);
  });

  it('when a block holds an unknown choice or long text, it must fall back and cut', () => {
    const blocks = parseProfileStyle({
      blocks: [
        { kind: 'recipe', id: 'a', show: 'everything' },
        { kind: 'text', id: 't', text: 'a'.repeat(500), size: 'xl' },
      ],
    }).blocks;
    expect(blocks).toEqual([
      { kind: 'recipe', id: 'a', show: 'photo' },
      { kind: 'text', id: 't', text: 'a'.repeat(TEXT_BLOCK_LIMIT), size: 'm' },
    ]);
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

describe('moveToIndex', () => {
  it('when an item is dragged down, it must land at the new place and the rest close up', () => {
    expect(moveToIndex(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
  });

  it('when an item is dragged up, it must land before the item that was there', () => {
    expect(moveToIndex(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c']);
  });

  it('when an item moves one step up, it must swap places with the one above', () => {
    expect(moveToIndex(['a', 'b', 'c'], 2, 1)).toEqual(['a', 'c', 'b']);
  });

  it('when an index is out of range, it must leave the order as it is', () => {
    expect(moveToIndex(['a', 'b'], 0, 5)).toEqual(['a', 'b']);
  });
});
