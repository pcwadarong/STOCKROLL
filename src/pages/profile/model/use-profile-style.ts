import { useState } from 'react';

import { DEFAULT_PROFILE_STYLE, parseProfileStyle, type ProfileStyle } from '@/entities/profile';

const STORAGE_KEY = 'stockroll:profile';

/** Shown in place of a name the user has not written yet. */
export const NAME_PLACEHOLDER = 'Your name';

// The latest style when the browser refused to store it. Viewing and editing are separate screens
// that each read the style afresh, so without this an edit would be gone on the way back.
let unsaved: ProfileStyle | undefined;

/**
 * Reads the profile style of this device.
 * @returns the latest style, or the default when there is none to read
 */
export const readProfileStyle = (): ProfileStyle => {
  if (unsaved) return unsaved;
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored ? parseProfileStyle(JSON.parse(stored)) : DEFAULT_PROFILE_STYLE;
  } catch {
    return DEFAULT_PROFILE_STYLE;
  }
};

/**
 * Remembers the profile style on this device. Storage can be full or blocked (private mode); the
 * style then lasts until the page is closed or reloaded.
 * @param style the whole style to keep
 */
export const keepProfileStyle = (style: ProfileStyle) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(style));
    unsaved = undefined;
  } catch {
    unsaved = style;
  }
};

/**
 * The profile's look and words, remembered on this device until profiles are kept with the
 * account.
 * @returns the style and `update` to change some of it
 */
export const useProfileStyle = () => {
  const [style, setStyle] = useState(readProfileStyle);
  const update = (patch: Partial<ProfileStyle>) =>
    setStyle(current => {
      const next = { ...current, ...patch };
      keepProfileStyle(next);
      return next;
    });
  return { style, update };
};
