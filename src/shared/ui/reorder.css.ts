import { vars } from '@seed-design/css/vars';
import { style } from '@vanilla-extract/css';

// Controls of a list put in order with `dragToReorder` (`drag-reorder.ts`).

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
