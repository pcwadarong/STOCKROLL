import { describe, expect, it } from 'vitest';

import { gridCells, gridPointAt, gridPosition, stepGridPoint } from './shift-grid';

const SCALE = { min: -9, max: 9, step: 1 };

describe('shift grid', () => {
  it('when the pointer is at the corners and middle, it must pick the matching steps', () => {
    expect(gridPointAt(SCALE, 0, 0)).toEqual({ x: -9, y: 9 });
    expect(gridPointAt(SCALE, 1, 1)).toEqual({ x: 9, y: -9 });
    expect(gridPointAt(SCALE, 0.5, 0.5)).toEqual({ x: 0, y: 0 });
  });

  it('when the pointer is dragged past the edge, it must stop at the last step', () => {
    expect(gridPointAt(SCALE, -0.3, 1.4)).toEqual({ x: -9, y: -9 });
  });

  it('when a point is placed and read back, it must land on the same step', () => {
    for (const point of [
      { x: 3, y: -2 },
      { x: -9, y: 9 },
      { x: 0, y: 0 },
    ]) {
      const { left, top } = gridPosition(SCALE, point);
      expect(gridPointAt(SCALE, left, top)).toEqual(point);
    }
  });

  it('when a point is drawn, it must sit at the centre of its own cell, where the dot is', () => {
    const cells = [-9, -3, 0, 4, 9].map(
      x => gridPosition(SCALE, { x, y: 0 }).left * gridCells(SCALE),
    );
    expect(cells).toEqual([0.5, 6.5, 9.5, 13.5, 18.5]);
  });

  it('when the outermost values are drawn, they must sit inside the border', () => {
    const { left, top } = gridPosition(SCALE, { x: 9, y: 9 });
    expect(left).toBeLessThan(1);
    expect(top).toBeGreaterThan(0);
  });

  it('when the pointer is anywhere in a cell, it must pick that cell, not a neighbour', () => {
    const cell = 1 / gridCells(SCALE);
    // The cell of +3 is the 13th from the left: index 12.
    expect(gridPointAt(SCALE, 12 * cell + 0.01, 0.5).x).toBe(3);
    expect(gridPointAt(SCALE, 13 * cell - 0.01, 0.5).x).toBe(3);
    expect(gridPointAt(SCALE, 13 * cell + 0.01, 0.5).x).toBe(4);
  });

  it('when arrow keys are pressed, it must move x across and y up and down, stopping at the edge', () => {
    expect(stepGridPoint(SCALE, { x: 0, y: 0 }, 'ArrowRight')).toEqual({ x: 1, y: 0 });
    expect(stepGridPoint(SCALE, { x: 0, y: 0 }, 'ArrowUp')).toEqual({ x: 0, y: 1 });
    expect(stepGridPoint(SCALE, { x: 9, y: -9 }, 'ArrowRight')).toEqual({ x: 9, y: -9 });
    expect(stepGridPoint(SCALE, { x: 9, y: -9 }, 'ArrowDown')).toEqual({ x: 9, y: -9 });
    expect(stepGridPoint(SCALE, { x: 0, y: 0 }, 'Enter')).toBeUndefined();
  });
});
