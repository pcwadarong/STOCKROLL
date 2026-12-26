import { BRAND } from '@/shared/config/palette';

import {
  PROFILE_LINE_SIZES,
  type ProfileBlock,
  RECIPE_SHOWS,
  TEXT_BLOCK_LIMIT,
} from './profile-blocks';

export type ProfileType = 'poster' | 'plain';
export type ProfileOpening = 'name' | 'photo';
export type ProfileSpacing = 'tight' | 'wide';
export type ProfilePhotos = 'rows' | 'single';
export type ProfileMenu = 'list' | 'swipe';

/**
 * How the user's profile looks and what it says. One per user, remembered on this device until
 * profiles are stored with the account.
 */
export type ProfileStyle = {
  /** Page color as `#rrggbb`. */
  background: string;
  /** Color of the name, the numbers and the lines, as `#rrggbb`. */
  accent: string;
  /** `poster` sets the name in the display face; `plain` in heavy sans-serif. */
  nameType: ProfileType;
  /** What the page opens with: the name in large type, or a photo with the name over it. */
  opening: ProfileOpening;
  /** Recipe whose example photo opens the page. Empty picks the first photo on the page. */
  cover: string;
  name: string;
  intro: string;
  /** Face of the user's own lines between the blocks. */
  lineType: ProfileType;
  spacing: ProfileSpacing;
  /** `rows` sets photos in rows of one height; `single` one under another. */
  photos: ProfilePhotos;
  /** `list` lists recipes one per line; `swipe` lines them up as cards that scroll sideways. */
  menu: ProfileMenu;
  /**
   * What the page holds, top to bottom. `null` until the user changes it: the page then holds
   * every recipe with a photo, which it can only know once the recipes have loaded.
   */
  blocks: ProfileBlock[] | null;
  /** Instagram user name without the `@`. Empty shows no link. */
  instagram: string;
};

/** Longest text each field keeps. */
export const PROFILE_LIMITS = { name: 40, intro: 160, instagram: 30 };

export const PROFILE_TYPES = [
  { value: 'poster', label: 'Poster' },
  { value: 'plain', label: 'Plain' },
] as const satisfies readonly { value: ProfileType; label: string }[];

export const PROFILE_OPENINGS = [
  { value: 'name', label: 'Name' },
  { value: 'photo', label: 'Photo' },
] as const satisfies readonly { value: ProfileOpening; label: string }[];

export const PROFILE_SPACINGS = [
  { value: 'tight', label: 'Tight' },
  { value: 'wide', label: 'Wide' },
] as const satisfies readonly { value: ProfileSpacing; label: string }[];

export const PROFILE_PHOTO_LAYOUTS = [
  { value: 'rows', label: 'Rows' },
  { value: 'single', label: 'One column' },
] as const satisfies readonly { value: ProfilePhotos; label: string }[];

export const PROFILE_MENUS = [
  { value: 'list', label: 'List' },
  { value: 'swipe', label: 'Swipe' },
] as const satisfies readonly { value: ProfileMenu; label: string }[];

/** Page colors offered beside the color picker. Three fit beside it on one line. */
export const PROFILE_BACKGROUND_SWATCHES = [
  { value: BRAND.cream, label: 'Cream' },
  { value: '#d8d7d3', label: 'Gray' },
  { value: BRAND.black, label: 'Black' },
] as const;

/** Accent colors offered beside the color picker. Three fit beside it on one line. */
export const PROFILE_ACCENT_SWATCHES = [
  { value: BRAND.red, label: 'Red' },
  { value: BRAND.green, label: 'Green' },
  { value: BRAND.black, label: 'Ink' },
] as const;

export const DEFAULT_PROFILE_STYLE: ProfileStyle = {
  background: BRAND.cream,
  accent: BRAND.red,
  nameType: 'poster',
  opening: 'name',
  cover: '',
  name: '',
  intro: '',
  lineType: 'poster',
  spacing: 'tight',
  photos: 'rows',
  menu: 'list',
  blocks: null,
  instagram: '',
};

const HEX = /^#[0-9a-f]{6}$/i;
const hexOr = (value: unknown, fallback: string) =>
  typeof value === 'string' && HEX.test(value) ? value.toLowerCase() : fallback;
const oneOf = <T extends string>(
  options: readonly { value: T }[],
  value: unknown,
  fallback: T,
): T => options.find(option => option.value === value)?.value ?? fallback;
// Counts characters the way the text fields do, so an emoji is one and is never cut in half.
const textOf = (value: unknown, limit: number) => {
  if (typeof value !== 'string') return '';
  if (value.length <= limit) return value;
  const characters = [...new Intl.Segmenter().segment(value)];
  return characters
    .slice(0, limit)
    .map(({ segment }) => segment)
    .join('');
};
// Keeps the blocks that are whole, each id once, so a recipe is never on the page twice.
const blocksOf = (value: unknown): ProfileBlock[] | null => {
  if (!Array.isArray(value)) return null;
  const seen = new Set<string>();
  return value.flatMap((item: unknown): ProfileBlock[] => {
    const raw = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    if (typeof raw.id !== 'string' || raw.id === '' || seen.has(raw.id)) return [];
    seen.add(raw.id);
    if (raw.kind === 'recipe')
      return [{ kind: 'recipe', id: raw.id, show: oneOf(RECIPE_SHOWS, raw.show, 'photo') }];
    if (raw.kind === 'text')
      return [
        {
          kind: 'text',
          id: raw.id,
          text: textOf(raw.text, TEXT_BLOCK_LIMIT),
          size: oneOf(PROFILE_LINE_SIZES, raw.size, 'm'),
        },
      ];
    return [];
  });
};

/**
 * Keeps the part of an Instagram user name the site accepts: letters, digits, dots and
 * underscores, without a leading `@`.
 * @param value what the user typed or pasted
 * @returns the cleaned user name, possibly empty
 */
export const cleanInstagram = (value: string) =>
  value
    .trim()
    .replace(/^@/, '')
    .replace(/[^a-z0-9._]/gi, '')
    .slice(0, PROFILE_LIMITS.instagram);

/**
 * Rebuilds a profile style from stored JSON, field by field. Anything missing or not recognized
 * falls back to the default, so a value saved by an older version never breaks the profile.
 * @param stored the parsed value read from storage
 * @returns a complete, valid profile style
 */
export const parseProfileStyle = (stored: unknown): ProfileStyle => {
  const raw = (stored && typeof stored === 'object' ? stored : {}) as Record<string, unknown>;
  const base = DEFAULT_PROFILE_STYLE;
  return {
    background: hexOr(raw.background, base.background),
    accent: hexOr(raw.accent, base.accent),
    nameType: oneOf(PROFILE_TYPES, raw.nameType, base.nameType),
    opening: oneOf(PROFILE_OPENINGS, raw.opening, base.opening),
    cover: typeof raw.cover === 'string' ? raw.cover : base.cover,
    name: textOf(raw.name, PROFILE_LIMITS.name),
    intro: textOf(raw.intro, PROFILE_LIMITS.intro),
    lineType: oneOf(PROFILE_TYPES, raw.lineType, base.lineType),
    spacing: oneOf(PROFILE_SPACINGS, raw.spacing, base.spacing),
    photos: oneOf(PROFILE_PHOTO_LAYOUTS, raw.photos, base.photos),
    menu: oneOf(PROFILE_MENUS, raw.menu, base.menu),
    blocks: blocksOf(raw.blocks),
    instagram: typeof raw.instagram === 'string' ? cleanInstagram(raw.instagram) : '',
  };
};

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map(at => {
    const channel = parseInt(hex.slice(at, at + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (a: string, b: string) => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
};

const DARK_INK = BRAND.black;
const LIGHT_INK = BRAND.cream;

/** Least contrast large type needs against its background (WCAG AA for large text). */
const LARGE_TEXT_CONTRAST = 3;

/**
 * Picks the colors the profile is drawn with. Text is dark on a light page and light on a dark
 * one. The accent is used as picked unless it would be hard to read on the page; then it falls
 * back to the text color, so a red name never disappears into a red page.
 * @param style the profile style
 * @returns the page, text, quieter text and accent colors
 */
export const profileColors = (style: Pick<ProfileStyle, 'background' | 'accent'>) => {
  const page = HEX.test(style.background) ? style.background : DEFAULT_PROFILE_STYLE.background;
  const dark = luminance(page) > 0.18;
  const ink = dark ? DARK_INK : LIGHT_INK;
  const accent =
    HEX.test(style.accent) && contrast(style.accent, page) >= LARGE_TEXT_CONTRAST
      ? style.accent
      : ink;
  return { page, ink, accent, accentFallback: accent !== style.accent };
};

/**
 * Moves one item to a new place, as after a drag or an arrow button.
 * @param items the items in the order they are shown now
 * @param from index the item is at
 * @param to index it should end up at
 * @returns a new array, or a copy of the same order when either index is out of range
 */
export const moveToIndex = <T>(items: readonly T[], from: number, to: number) => {
  const item = items[from];
  if (item === undefined || to < 0 || to >= items.length) return [...items];
  const next = items.filter((_, at) => at !== from);
  next.splice(to, 0, item);
  return next;
};
