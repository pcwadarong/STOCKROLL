import { useState } from 'react';

import { DEFAULT_PROFILE_STYLE, parseProfileStyle, type ProfileStyle } from '@/entities/profile';

const STORAGE_KEY = 'stockroll:profile';

/** Shown in place of a name the user has not written yet. */
export const NAME_PLACEHOLDER = 'Your name';

const readStored = (): ProfileStyle => {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored ? parseProfileStyle(JSON.parse(stored)) : DEFAULT_PROFILE_STYLE;
  } catch {
    return DEFAULT_PROFILE_STYLE;
  }
};

/**
 * The profile's look and words, remembered on this device until profiles are kept with the
 * account.
 * @returns the style and `update` to change some of it
 */
export const useProfileStyle = () => {
  const [style, setStyle] = useState(readStored);
  const update = (patch: Partial<ProfileStyle>) =>
    setStyle(current => {
      const next = { ...current, ...patch };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Storage can be full or blocked (private mode); the style then lasts for this visit only.
      }
      return next;
    });
  return { style, update };
};
