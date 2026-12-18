import type { Scale } from '@/shared/lib/field-value';

/** A point on a white balance shift grid. `x` grows to the right, `y` grows upward. */
export type GridPoint = { x: number; y: number };

const clampStep = (value: number, { min, max }: Scale) =>
  Math.min(max, Math.max(min, Math.round(value)));

/**
 * Counts the cells across and down a grid, one per step. Each value owns an equal cell and sits
 * at its centre, so the outermost values are inside the border, not on it.
 * @param scale the steps of both axes
 * @returns number of cells along one side
 */
export const gridCells = (scale: Scale) => scale.max - scale.min + 1;

/**
 * Finds the grid point under a pointer.
 * @param scale the steps of both axes
 * @param across pointer position across the grid, 0 at the left edge and 1 at the right
 * @param down pointer position down the grid, 0 at the top and 1 at the bottom
 * @returns the point whose cell is under the pointer, kept within the grid
 */
export const gridPointAt = (scale: Scale, across: number, down: number): GridPoint => ({
  x: clampStep(scale.min + Math.floor(across * gridCells(scale)), scale),
  y: clampStep(scale.max - Math.floor(down * gridCells(scale)), scale),
});

/**
 * Places a grid point for drawing, at the centre of its cell.
 * @param scale the steps of both axes
 * @param point the point
 * @returns its position as fractions of the grid's width (from the left) and height (from the top)
 */
export const gridPosition = (scale: Scale, { x, y }: GridPoint) => ({
  left: (x - scale.min + 0.5) / gridCells(scale),
  top: (scale.max - y + 0.5) / gridCells(scale),
});

const MOVES: Readonly<Record<string, GridPoint>> = {
  ArrowRight: { x: 1, y: 0 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowUp: { x: 0, y: 1 },
  ArrowDown: { x: 0, y: -1 },
};

/**
 * Moves a grid point one step with an arrow key. The point stops at the edge.
 * @param scale the steps of both axes
 * @param point the point
 * @param key the key pressed
 * @returns the moved point, or undefined for a key that does not move it
 */
export const stepGridPoint = (
  scale: Scale,
  point: GridPoint,
  key: string,
): GridPoint | undefined => {
  const move = MOVES[key];
  return move && { x: clampStep(point.x + move.x, scale), y: clampStep(point.y + move.y, scale) };
};
