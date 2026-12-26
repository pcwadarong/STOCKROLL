/** Where a row sits in its list, from its bounding box. */
export type RowBox = { top: number; height: number };

/**
 * Works out where a dragged row lands. Going down, the row takes the place of each row whose
 * middle its bottom edge has passed; going up, each row whose middle its top edge has passed. The
 * leading edge, not the row's own middle, so a row held at either end of the list reaches that
 * end even when it is taller than the row there.
 * @param rows every row in the list, in order, measured when the drag started
 * @param from index of the dragged row
 * @param offset how far the row has been dragged, in pixels; down is positive
 * @returns the index the row would drop at
 */
export const dropIndex = (rows: readonly RowBox[], from: number, offset: number) => {
  const dragged = rows[from];
  if (!dragged) return from;
  const top = dragged.top + offset;
  const bottom = top + dragged.height;
  let to = from;
  rows.forEach((row, index) => {
    const middle = row.top + row.height / 2;
    if (index > from && bottom > middle) to = Math.max(to, index);
    if (index < from && top < middle) to = Math.min(to, index);
  });
  return to;
};

/**
 * Keeps a drag inside its list: the row can go as far up as the first row's top and as far down
 * as the last row's bottom.
 * @param rows every row in the list, in order, measured when the drag started
 * @param from index of the dragged row
 * @param offset how far the pointer has moved, in pixels; down is positive
 * @returns the offset, held to the list's ends
 */
export const clampDrag = (rows: readonly RowBox[], from: number, offset: number) => {
  const dragged = rows[from];
  const first = rows[0];
  const last = rows[rows.length - 1];
  if (!dragged || !first || !last) return 0;
  const up = first.top - dragged.top;
  const down = last.top + last.height - (dragged.top + dragged.height);
  return Math.min(down, Math.max(up, offset));
};
