import { BRAND } from '@/shared/config/palette';

export type ProfileType = 'poster' | 'plain';
export type ProfileOpening = 'name' | 'photo';
export type ProfileLineSize = 's' | 'm' | 'l';
export type ProfileSpacing = 'tight' | 'wide';
// 'stagger' now means rows of one height; the stored value stays so saved profiles keep working.
export type ProfilePhotos = 'stagger' | 'single';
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
  /** Recipe whose example photo opens the page. Empty picks the first recipe with a photo. */
  cover: string;
  name: string;
  intro: string;
  /** Line set between the photos, part way down. Empty leaves it out. */
  middle: string;
  /** Line at the end of the page. Empty leaves it out. */
  closing: string;
  /** Face of the middle and closing lines. */
  lineType: ProfileType;
  lineSize: ProfileLineSize;
  spacing: ProfileSpacing;
  /** `stagger` sets photos in columns that start at different heights; `single` one under another. */
  photos: ProfilePhotos;
  /** `list` lists recipes one per line; `swipe` lines them up as cards that scroll sideways. */
  menu: ProfileMenu;
  /** Recipe ids in the order the user set. Recipes not in it follow in their own order. */
  order: string[];
  /** Recipes left off the profile. */
  hidden: string[];
  /** Recipes whose settings are shown. Settings stay private unless the user opens them up. */
  shownSettings: string[];
  /**
   * Photos in the order the user set, by the id of the recipe they belong to. Kept apart from
   * `order`, so the wall can run in another order than the menu.
   */
  photoOrder: string[];
  /** Photos left off the wall, by recipe id. The recipe itself stays on the profile. */
  hiddenPhotos: string[];
  /** Instagram user name without the `@`. Empty shows no link. */
  instagram: string;
};

/** Longest text each field keeps. */
export const PROFILE_LIMITS = { name: 40, intro: 160, middle: 120, closing: 120, instagram: 30 };

export const PROFILE_TYPES = [
  { value: 'poster', label: 'Poster' },
  { value: 'plain', label: 'Plain' },
] as const satisfies readonly { value: ProfileType; label: string }[];

export const PROFILE_OPENINGS = [
  { value: 'name', label: 'Name' },
  { value: 'photo', label: 'Photo' },
] as const satisfies readonly { value: ProfileOpening; label: string }[];

export const PROFILE_LINE_SIZES = [
  { value: 's', label: 'S' },
  { value: 'm', label: 'M' },
  { value: 'l', label: 'L' },
] as const satisfies readonly { value: ProfileLineSize; label: string }[];

export const PROFILE_SPACINGS = [
  { value: 'tight', label: 'Tight' },
  { value: 'wide', label: 'Wide' },
] as const satisfies readonly { value: ProfileSpacing; label: string }[];

export const PROFILE_PHOTO_LAYOUTS = [
  { value: 'stagger', label: 'Rows' },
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
  middle: '',
  closing: '',
  lineType: 'poster',
  lineSize: 'm',
  spacing: 'tight',
  photos: 'stagger',
  menu: 'list',
  order: [],
  hidden: [],
  shownSettings: [],
  photoOrder: [],
  hiddenPhotos: [],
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
const idsOf = (value: unknown) =>
  Array.isArray(value)
    ? [...new Set(value.filter((id): id is string => typeof id === 'string' && id !== ''))]
    : [];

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
    middle: textOf(raw.middle, PROFILE_LIMITS.middle),
    closing: textOf(raw.closing, PROFILE_LIMITS.closing),
    lineType: oneOf(PROFILE_TYPES, raw.lineType, base.lineType),
    lineSize: oneOf(PROFILE_LINE_SIZES, raw.lineSize, base.lineSize),
    spacing: oneOf(PROFILE_SPACINGS, raw.spacing, base.spacing),
    photos: oneOf(PROFILE_PHOTO_LAYOUTS, raw.photos, base.photos),
    menu: oneOf(PROFILE_MENUS, raw.menu, base.menu),
    order: idsOf(raw.order),
    hidden: idsOf(raw.hidden),
    shownSettings: idsOf(raw.shownSettings),
    photoOrder: idsOf(raw.photoOrder),
    hiddenPhotos: idsOf(raw.hiddenPhotos),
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
 * Puts items in the order the user set. Ids in `order` come first, in that order; everything
 * else follows in the order it came in. Ids that no longer exist are skipped.
 * @param items the items, each with an `id`
 * @param order ids in the user's order
 * @returns a new array in display order
 */
export const inProfileOrder = <T extends { id: string }>(
  items: readonly T[],
  order: readonly string[],
) => {
  const rank = new Map(order.map((id, index) => [id, index]));
  return items
    .map((item, index) => ({ item, index, at: rank.get(item.id) }))
    .sort((a, b) => {
      if (a.at !== undefined && b.at !== undefined) return a.at - b.at;
      if (a.at !== undefined) return -1;
      if (b.at !== undefined) return 1;
      return a.index - b.index;
    })
    .map(entry => entry.item);
};

/**
 * Moves one item a step up or down and returns the full order to store. Starts from the order
 * on screen, so recipes that were never moved get a place too.
 * @param shown ids in the order they are shown now
 * @param id the item to move
 * @param step -1 to move up, 1 to move down
 * @returns the new order, or the same one when the item is already at that end
 */
export const moveInOrder = (shown: readonly string[], id: string, step: -1 | 1) => {
  const from = shown.indexOf(id);
  const to = from + step;
  if (from < 0 || to < 0 || to >= shown.length) return [...shown];
  const next = [...shown];
  next.splice(from, 1);
  next.splice(to, 0, id);
  return next;
};

/**
 * Moves one item to a new place and returns the full order to store, as after a drag.
 * @param shown ids in the order they are shown now
 * @param from index the item is at
 * @param to index it should end up at
 * @returns the new order, or the same one when either index is out of range
 */
export const moveToIndex = (shown: readonly string[], from: number, to: number) => {
  const id = shown[from];
  if (id === undefined || to < 0 || to >= shown.length) return [...shown];
  const next = shown.filter((_, at) => at !== from);
  next.splice(to, 0, id);
  return next;
};

/**
 * Adds an id to a list or takes it out.
 * @param ids the current list
 * @param id the id to switch
 * @param on whether it should be in the list
 * @returns a new list
 */
export const switchId = (ids: readonly string[], id: string, on: boolean) =>
  on ? [...new Set([...ids, id])] : ids.filter(item => item !== id);

/**
 * Picks the photos that go on the wall, in the order the user set for photos. Photos the user
 * left off are skipped; photos never moved follow in the order they came in.
 * @param photos the photos that could go on the wall, each with the id of its recipe
 * @param style the profile style, for the photo order and the photos left off
 * @returns a new array in wall order
 */
export const wallPhotos = <T extends { id: string }>(
  photos: readonly T[],
  style: Pick<ProfileStyle, 'photoOrder' | 'hiddenPhotos'>,
) =>
  inProfileOrder(photos, style.photoOrder).filter(photo => !style.hiddenPhotos.includes(photo.id));
