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

// One recipe per row: its name, then moving it and what it shows.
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

export const recipeHead = style({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'baseline',
  gap: vars.$dimension.x2,
  minWidth: 0,
});

export const recipeNumber = style([labelText, { color: vars.$color.fg.brand }]);

export const recipeName = style({ fontWeight: vars.$fontWeight.bold, overflowWrap: 'anywhere' });

export const recipeLook = style([labelText, { color: vars.$color.fg.neutralSubtle }]);

// A photo row: the photo small on the left, its recipe and tools beside it.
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

// Off the wall: faded, so the list still shows where it would go.
export const photoOff = style({ opacity: 0.35 });

export const photoBody = style({ display: 'grid', gap: vars.$dimension.x2, minWidth: 0 });

export const recipeRow = style({
  gridTemplateColumns: 'auto minmax(0, 1fr) auto',
  alignItems: 'center',
  columnGap: vars.$dimension.x2,
});

// The handle a row is dragged by. Wide enough for a thumb, and it keeps the page from scrolling
// while it is held.
export const grip = style({
  display: 'grid',
  placeItems: 'center',
  alignSelf: 'stretch',
  minWidth: vars.$dimension.x10,
  color: vars.$color.fg.neutralSubtle,
  cursor: 'grab',
  touchAction: 'none',
  userSelect: 'none',
  WebkitUserSelect: 'none',
  selectors: { '[data-dragging] > &': { cursor: 'grabbing' } },
});

// What a recipe shows, on a line of its own so the two choices read together.
export const recipeChecks = style({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: vars.$dimension.x2,
  columnGap: vars.$dimension.x5,
});

// Moving a recipe, one button over the other at the row's end.
export const recipeArrows = style({ display: 'grid', gap: vars.$dimension.x1 });
