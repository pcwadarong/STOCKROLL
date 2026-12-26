import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_PROFILE_STYLE } from '@/entities/profile';

import { keepProfileStyle, readProfileStyle } from './use-profile-style';

let stored: Map<string, string>;
let full: boolean;

beforeEach(() => {
  stored = new Map();
  full = false;
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (full) throw new DOMException('Full', 'QuotaExceededError');
      stored.set(key, value);
    },
  });
});

afterEach(() => vi.unstubAllGlobals());

const named = (name: string) => ({ ...DEFAULT_PROFILE_STYLE, name });

describe('keepProfileStyle', () => {
  it('when the browser cannot store the style, the next screen must still read the latest one', () => {
    keepProfileStyle(named('Before'));
    full = true;
    keepProfileStyle(named('After'));
    expect(readProfileStyle().name).toBe('After');
  });

  it('when storing works again, it must read what is stored', () => {
    full = true;
    keepProfileStyle(named('Unsaved'));
    full = false;
    keepProfileStyle(named('Saved'));
    stored.clear();
    expect(readProfileStyle()).toEqual(DEFAULT_PROFILE_STYLE);
  });
});
