/** A photo on the profile wall, with its width over its height. */
export type WallPhoto = { id: string; ratio: number };

/**
 * One row of the wall. Its photos share a height and together fill the width. `spare` is empty
 * room, in the same units as a ratio, left at the end of a row that would otherwise grow too tall.
 */
export type WallRow<T extends WallPhoto> = { photos: T[]; spare: number };

/** Ratio assumed for a photo whose size is not known yet: a portrait 4:5. */
export const UNKNOWN_RATIO = 0.8;

/** A row may grow this much taller than the aim before it stops filling the width. */
export const MAX_ROW_STRETCH = 1.5;

// Long enough for a run of panoramas or square crops, short enough to keep the search small.
const MAX_IN_ROW = 6;

const ratioOf = (photo: WallPhoto) => (photo.ratio > 0 ? photo.ratio : UNKNOWN_RATIO);

/**
 * Breaks photos into rows of one height each, keeping their order and their shape. The aim is a
 * row of `perRow` portraits; among all ways to break the photos, the one whose rows stay closest
 * to that height wins, so the last row is not left with a single photo and a hole beside it.
 * Sizes are relative to the width, so the result does not depend on it.
 * @param photos photos in display order
 * @param perRow how many portrait photos make a row of the height aimed at; 1 gives each photo
 *   its own row
 * @returns the rows from top to bottom
 */
export const wallRows = <T extends WallPhoto>(
  photos: readonly T[],
  perRow: number,
): WallRow<T>[] => {
  const count = Math.max(1, Math.floor(perRow));
  // Row width over row height that gives the height aimed at.
  const aim = count * UNKNOWN_RATIO;
  const row = (members: T[]): WallRow<T> => {
    const sum = members.reduce((total, photo) => total + ratioOf(photo), 0);
    return { photos: members, spare: Math.max(0, aim / MAX_ROW_STRETCH - sum) };
  };
  if (count === 1) return photos.map(photo => row([photo]));

  // best[j]: lowest cost of setting the first j photos; from[j]: where its last row starts.
  const best = [0];
  const from = [0];
  for (let end = 1; end <= photos.length; end += 1) {
    best[end] = Infinity;
    let sum = 0;
    for (let start = end - 1; start >= Math.max(0, end - MAX_IN_ROW); start -= 1) {
      sum += ratioOf(photos[start]!);
      // Height over the aim: above 1 the row is taller than wanted, below 1 shorter.
      const cost = best[start]! + (aim / sum - 1) ** 2;
      if (cost < best[end]!) {
        best[end] = cost;
        from[end] = start;
      }
    }
  }

  const rows: WallRow<T>[] = [];
  for (let end = photos.length; end > 0; end = from[end]!) {
    rows.unshift(row(photos.slice(from[end], end)));
  }
  return rows;
};
