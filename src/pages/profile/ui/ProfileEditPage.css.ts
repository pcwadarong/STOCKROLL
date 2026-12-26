import { vars } from '@seed-design/css/vars';
import { style } from '@vanilla-extract/css';

import { labelText } from '@/shared/ui/label.css';

// The profile drawn at the width it will be read at, scrolling inside its own frame.
export const screen = style({
  width: '100%',
  height: '100%',
  overflowY: 'auto',
  overscrollBehavior: 'contain',
  border: `1px solid ${vars.$color.stroke.neutralWeak}`,
  borderRadius: vars.$radius.r2,
});

export const phone = style({ maxWidth: '24rem' });

export const note = style({ margin: 0, color: vars.$color.fg.neutralSubtle });

// Example photos to open the profile with, in a row that wraps.
export const covers = style({
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(3.5rem, 1fr))',
  gap: vars.$dimension.x2,
  margin: 0,
  padding: 0,
  listStyle: 'none',
});

export const cover = style({
  display: 'block',
  width: '100%',
  padding: 0,
  border: `1px solid ${vars.$color.stroke.neutralWeak}`,
  borderRadius: vars.$radius.r1,
  background: 'none',
  cursor: 'pointer',
  overflow: 'hidden',
  selectors: {
    '&[aria-pressed="true"]': {
      outline: `2px solid ${vars.$color.fg.positive}`,
      outlineOffset: vars.$dimension.x0_5,
    },
  },
});

export const coverImage = style({
  display: 'block',
  width: '100%',
  aspectRatio: '1',
  objectFit: 'cover',
});

// One block per row: its handle, its picture, what it shows, then moving it.
export const recipes = style({ display: 'grid', margin: 0, padding: 0, listStyle: 'none' });

export const recipe = style({
  display: 'grid',
  position: 'relative',
  background: vars.$color.bg.layerDefault,
  selectors: {
    // Lifted over its neighbors while it follows the pointer.
    '&[data-dragging]': {
      zIndex: 1,
      borderBottomColor: 'transparent',
      outline: `1px solid ${vars.$color.stroke.neutralWeak}`,
    },
  },
  gap: vars.$dimension.x2,
  paddingBlock: vars.$dimension.x3,
  borderBottom: `1px solid ${vars.$color.stroke.neutralSubtle}`,
});

export const recipeName = style({ fontWeight: vars.$fontWeight.bold, overflowWrap: 'anywhere' });

// A block row: the photo small on the left, its recipe and tools beside it.
export const photoRow = style({
  gridTemplateColumns: 'auto 3.5rem minmax(0, 1fr) auto',
  alignItems: 'center',
  columnGap: vars.$dimension.x3,
});

export const photoThumb = style({
  display: 'block',
  width: '100%',
  aspectRatio: '1',
  objectFit: 'cover',
  borderRadius: vars.$radius.r1,
  transition: 'opacity 150ms ease',
});

// Not shown on the page: faded, so the list still shows where it would go.
export const photoOff = style({ opacity: 0.35 });

export const photoBody = style({ display: 'grid', gap: vars.$dimension.x2, minWidth: 0 });

// The handle a row is dragged by, and moved with the arrow keys once focused. Wide enough for a
// thumb, and it keeps the page from scrolling while it is held.
export const grip = style({
  display: 'grid',
  placeItems: 'center',
  alignSelf: 'stretch',
  minWidth: vars.$dimension.x10,
  padding: 0,
  border: 0,
  borderRadius: vars.$radius.r1,
  background: 'none',
  color: vars.$color.fg.neutralMuted,
  font: 'inherit',
  fontSize: vars.$fontSize.t6,
  cursor: 'grab',
  touchAction: 'none',
  userSelect: 'none',
  WebkitUserSelect: 'none',
  selectors: {
    '[data-dragging] > &': { cursor: 'grabbing' },
    '&:focus-visible': { outline: `2px solid ${vars.$color.stroke.neutralContrast}` },
  },
});

// Stands in for a photo: a text block, or a recipe without one.
export const textMark = style([
  labelText,
  {
    display: 'grid',
    placeItems: 'center',
    width: '100%',
    aspectRatio: '1',
    borderRadius: vars.$radius.r1,
    border: `1px solid ${vars.$color.stroke.neutralWeak}`,
    color: vars.$color.fg.neutralSubtle,
  },
]);

// Taking a block off the page: a bare icon in the row's top corner, the whole square tappable.
export const remove = style({
  display: 'grid',
  placeItems: 'center',
  alignSelf: 'start',
  width: vars.$dimension.x10,
  height: vars.$dimension.x10,
  marginTop: `calc(${vars.$dimension.x2} * -1)`,
  padding: 0,
  border: 0,
  borderRadius: vars.$radius.r1,
  background: 'none',
  color: vars.$color.fg.neutralMuted,
  fontSize: vars.$dimension.x5,
  cursor: 'pointer',
  selectors: {
    '&:hover': { color: vars.$color.fg.neutral },
    '&:focus-visible': { outline: `2px solid ${vars.$color.stroke.neutralContrast}` },
  },
});

export const addBar = style({ display: 'flex', flexWrap: 'wrap', gap: vars.$dimension.x2 });

// Recipes that can still come onto the page, under the button that opened them.
export const importList = style({
  display: 'grid',
  gap: vars.$dimension.x2,
  paddingTop: vars.$dimension.x2,
  borderTop: `1px solid ${vars.$color.stroke.neutralSubtle}`,
});

export const importRow = style({
  gridTemplateColumns: '3.5rem minmax(0, 1fr) auto',
  alignItems: 'center',
  columnGap: vars.$dimension.x3,
});
