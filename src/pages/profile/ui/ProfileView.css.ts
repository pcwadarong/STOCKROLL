import { vars } from '@seed-design/css/vars';
import { createVar, keyframes, style, styleVariants } from '@vanilla-extract/css';

import { REDUCED_MOTION_QUERY } from '@/shared/config/responsive';
import { displayText, labelText } from '@/shared/ui/label.css';

// The user's colors, set on the root from their style. Everything inside reads these.
export const pageColor = createVar();
export const inkColor = createVar();
export const accentColor = createVar();

// Space between photos, and between the parts of the page.
const gap = createVar();
// Side margin of the page.
const edge = createVar();
const section = createVar();
// Size of the middle and closing lines, as a share of their base size.
export const lineScale = createVar();

// Wide enough for the desktop layout: three columns, recipes in two.
const WIDE = '(min-width: 40rem)';
// Widest the content gets on a large screen.
const MAX_WIDTH = '72rem';

// Where the content starts and ends: the side margin, or more once the content is at its widest.
const contentInset = `max(${edge}, calc((100% - ${MAX_WIDTH}) / 2))`;

const faint = (share: number) => `color-mix(in srgb, ${inkColor} ${share}%, transparent)`;
// The dark wash under text set over a photo, darker toward the bottom where the text sits.
const scrim = (share: number) =>
  `color-mix(in srgb, ${vars.$color.bg.neutralInverted} ${share}%, transparent)`;

export const root = style({
  vars: { [gap]: vars.$dimension.x1, [section]: vars.$dimension.x8, [edge]: vars.$dimension.x4 },
  containerType: 'inline-size',
  display: 'flex',
  flexDirection: 'column',
  gap: section,
  minHeight: '100%',
  paddingBottom: vars.$dimension.x12,
  background: pageColor,
  color: inkColor,
  overflowWrap: 'anywhere',
});

// Everything but the cover. On a wide screen it keeps a readable width in the middle, while the
// page color and the cover, which sit outside it, run edge to edge.
export const content = style({
  containerType: 'inline-size',
  display: 'flex',
  flexDirection: 'column',
  gap: section,
  paddingInline: contentInset,
});

export const spacing = styleVariants({
  tight: {},
  wide: {
    vars: { [gap]: vars.$dimension.x5, [section]: vars.$dimension.x14, [edge]: vars.$dimension.x6 },
  },
});

// ---- Opening ----

export const head = style({
  display: 'grid',
  gap: vars.$dimension.x3,
  paddingTop: vars.$dimension.x10,
});

const nameBase = style({ margin: 0, color: accentColor, lineHeight: 0.92 });

export const name = styleVariants({
  // Sized to the column, so a short name fills the width and a long one wraps.
  poster: [nameBase, displayText, { fontSize: 'clamp(3rem, 21cqi, 11rem)' }],
  plain: [
    nameBase,
    {
      fontSize: 'clamp(2.5rem, 15cqi, 8rem)',
      fontWeight: 800,
      letterSpacing: '-0.03em',
    },
  ],
});

export const intro = style({
  maxWidth: '34rem',
  margin: 0,
  fontSize: vars.$fontSize.t5,
  lineHeight: 1.45,
});

export const link = style([
  labelText,
  {
    justifySelf: 'start',
    color: accentColor,
    textDecoration: 'none',
    borderBottom: `1px solid currentColor`,
    selectors: { '&:hover, &:focus-visible': { color: inkColor } },
  },
]);

// A photo across the full width of the page, the name and intro over its lower part.
export const cover = style({
  position: 'relative',
  display: 'grid',
  alignItems: 'end',
  aspectRatio: '4 / 5',
  maxHeight: '88svh',
  overflow: 'hidden',
  background: faint(12),
  '@container': { [WIDE]: { aspectRatio: '16 / 9' } },
});

export const coverImage = style({
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  objectFit: 'cover',
});

export const coverText = style({
  position: 'relative',
  display: 'grid',
  gap: vars.$dimension.x2,
  paddingTop: vars.$dimension.x16,
  paddingBottom: vars.$dimension.x5,
  // The photo runs edge to edge; the words on it start where the content below does.
  paddingInline: contentInset,
  // Light text over the photo whatever the page and accent colors are, the link included.
  vars: {
    [accentColor]: vars.$color.fg.neutralInverted,
    [inkColor]: vars.$color.fg.neutralInverted,
  },
  color: vars.$color.fg.neutralInverted,
  background: `linear-gradient(to top, ${scrim(62)}, ${scrim(0)})`,
});

// Smaller than on paper: over a photo the name only labels it.
export const coverName = style({
  // The cover spans the page, so its side margins come off to size the name to the content's width.
  fontSize: `clamp(2.25rem, calc((100cqi - 2 * ${edge}) * 0.12), 6rem)`,
});

export const coverIntro = style({ margin: 0, maxWidth: '34rem', lineHeight: 1.45 });

// ---- Recipe menu ----

export const menu = style({ display: 'grid', gap: vars.$dimension.x2 });

export const menuTitle = style([labelText, { margin: 0, color: faint(70) }]);

export const list = style({
  display: 'grid',
  margin: 0,
  padding: 0,
  listStyle: 'none',
  borderTop: `1px solid ${faint(30)}`,
  '@container': { [WIDE]: { gridTemplateColumns: '1fr 1fr', columnGap: vars.$dimension.x8 } },
});

export const row = style({
  display: 'grid',
  gridTemplateColumns: '2.25rem minmax(0, 1fr) auto',
  alignItems: 'baseline',
  columnGap: vars.$dimension.x2,
  width: '100%',
  paddingBlock: vars.$dimension.x3,
  paddingInline: 0,
  border: 0,
  borderBottom: `1px solid ${faint(30)}`,
  background: 'none',
  color: 'inherit',
  font: 'inherit',
  textAlign: 'left',
  cursor: 'pointer',
  transition: `color ${vars.$duration.d2}`,
  selectors: {
    '&:hover, &:focus-visible': { color: accentColor },
    '&[aria-pressed="true"]': { color: accentColor },
  },
  '@media': { [REDUCED_MOTION_QUERY]: { transition: 'none' } },
});

export const number = style([labelText, { color: accentColor }]);

export const rowName = style({ fontWeight: vars.$fontWeight.bold });

export const rowLook = style([labelText, { color: faint(65), textAlign: 'right' }]);

// The menu folded down to the recipe being shown.
export const picked = style({ display: 'grid', gap: vars.$dimension.x4 });

export const back = style([
  labelText,
  {
    justifySelf: 'start',
    padding: 0,
    paddingBlock: vars.$dimension.x1,
    border: 0,
    background: 'none',
    color: faint(75),
    cursor: 'pointer',
    selectors: { '&:hover, &:focus-visible': { color: accentColor } },
  },
]);

const rise = keyframes({
  from: { opacity: 0, transform: 'translateY(0.5rem)' },
  to: { opacity: 1, transform: 'none' },
});

// Appears with a short rise when a recipe is picked; still for anyone who asked for less motion.
export const enter = style({
  animation: `${rise} ${vars.$duration.d4} ${vars.$timingFunction.enter} both`,
  '@media': { [REDUCED_MOTION_QUERY]: { animation: 'none' } },
});

export const settings = style({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) auto',
  columnGap: vars.$dimension.x4,
  rowGap: vars.$dimension.x1,
  margin: 0,
  '@container': { [WIDE]: { maxWidth: '30rem' } },
});

// Lets each label and value pair sit in the list's two columns.
export const settingRow = style({ display: 'contents' });

export const settingLabel = style({ color: faint(70) });

export const settingValue = style({
  margin: 0,
  fontWeight: vars.$fontWeight.bold,
  textAlign: 'right',
});

export const actions = style({ display: 'flex', flexWrap: 'wrap', gap: vars.$dimension.x2 });

export const action = style([
  labelText,
  {
    paddingBlock: vars.$dimension.x2,
    paddingInline: vars.$dimension.x3,
    border: `1px solid ${faint(45)}`,
    borderRadius: vars.$radius.r1,
    background: 'none',
    color: 'inherit',
    cursor: 'pointer',
    transition: `transform ${vars.$duration.d1}`,
    selectors: {
      '&:hover, &:focus-visible': { borderColor: accentColor, color: accentColor },
      '&:active': { transform: 'scale(0.97)' },
    },
    '@media': { [REDUCED_MOTION_QUERY]: { transition: 'none' } },
  },
]);

// Recipes as cards in a row that scrolls sideways inside itself, the page never does.
export const swipe = style({
  display: 'flex',
  gap: vars.$dimension.x3,
  margin: 0,
  marginInline: `calc(${edge} * -1)`,
  paddingInline: edge,
  paddingBottom: vars.$dimension.x2,
  listStyle: 'none',
  overflowX: 'auto',
  overscrollBehaviorX: 'contain',
  scrollSnapType: 'x mandatory',
  scrollPaddingInline: edge,
  scrollbarWidth: 'none',
});

export const card = style({
  display: 'grid',
  alignContent: 'start',
  gap: vars.$dimension.x1_5,
  width: '9.5rem',
  padding: 0,
  border: 0,
  background: 'none',
  color: 'inherit',
  font: 'inherit',
  textAlign: 'left',
  cursor: 'pointer',
  selectors: {
    '&:hover, &:focus-visible, &[aria-pressed="true"]': { color: accentColor },
  },
});

export const swipeItem = style({ flex: 'none', scrollSnapAlign: 'start' });

export const thumb = style({
  display: 'block',
  width: '100%',
  aspectRatio: '4 / 5',
  objectFit: 'cover',
  background: faint(12),
  transition: `outline-color ${vars.$duration.d2}`,
  outline: '2px solid transparent',
  outlineOffset: vars.$dimension.x0_5,
  selectors: { [`${card}[aria-pressed="true"] &`]: { outlineColor: accentColor } },
});

export const emptyThumb = style([thumb, { display: 'grid', placeItems: 'center' }]);

// ---- Photos ----

export const wall = style({ display: 'grid', gap });

export const wallTitle = style([labelText, { margin: 0, color: faint(70) }]);

export const columns = style({ display: 'grid', alignItems: 'start', gap });

export const column = style({
  display: 'grid',
  gap,
  selectors: {
    // Every other column starts lower, so the photos do not line up in rows.
    [`${columns} > &:nth-child(even)`]: { marginTop: vars.$dimension.x12 },
    [`${columns} > &:nth-child(3)`]: { marginTop: vars.$dimension.x6 },
  },
});

export const figure = style({ display: 'grid', gap: vars.$dimension.x1_5, margin: 0 });

export const photo = style({
  display: 'block',
  width: '100%',
  height: 'auto',
  background: faint(12),
});

export const fadeIn = style({
  animation: `${rise} ${vars.$duration.d6} ${vars.$timingFunction.enter} both`,
  '@media': { [REDUCED_MOTION_QUERY]: { animation: 'none' } },
});

// Captions only where there is room around the photos; a tight wall is pictures alone.
export const caption = style([
  labelText,
  {
    color: faint(65),
    selectors: { [`${spacing.tight} &`]: { display: 'none' } },
  },
]);

// ---- Lines of the user's own ----

const lineBase = style({ margin: 0, color: accentColor, paddingBlock: vars.$dimension.x4 });

export const line = styleVariants({
  poster: [
    lineBase,
    displayText,
    {
      fontSize: `calc(2.25rem * ${lineScale})`,
      '@container': { [WIDE]: { fontSize: `calc(3.5rem * ${lineScale})` } },
    },
  ],
  plain: [
    lineBase,
    {
      fontSize: `calc(1.5rem * ${lineScale})`,
      fontWeight: 600,
      lineHeight: 1.25,
      letterSpacing: '-0.01em',
      '@container': { [WIDE]: { fontSize: `calc(2.25rem * ${lineScale})` } },
    },
  ],
});

export const closing = style({ textAlign: 'center' });

export const empty = style({ margin: 0, color: faint(70) });
