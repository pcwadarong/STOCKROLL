/** A photo on the profile wall, with its width over its height. */
export type WallPhoto = { id: string; ratio: number };

/** A run of photos set in columns, or one wide photo across the whole width. */
export type WallBlock<T extends WallPhoto> =
  { kind: 'columns'; columns: T[][] } | { kind: 'wide'; photo: T };

/**
 * From this ratio up a photo is a panorama and takes the whole width. 2:1 leaves ordinary 16:9
 * and 3:2 frames in the columns.
 */
export const WIDE_RATIO = 2;

/** Ratio assumed for a photo whose size is not known yet: a portrait 4:5. */
export const UNKNOWN_RATIO = 0.8;

const isWide = (photo: WallPhoto) => photo.ratio >= WIDE_RATIO;

// Each photo goes to the column that is shortest so far, so the columns end close together.
const intoColumns = <T extends WallPhoto>(photos: readonly T[], count: number) => {
  const columns = Array.from({ length: count }, () => [] as T[]);
  const heights = Array.from({ length: count }, () => 0);
  photos.forEach(photo => {
    const shortest = heights.indexOf(Math.min(...heights));
    columns[shortest]!.push(photo);
    heights[shortest]! += 1 / (photo.ratio > 0 ? photo.ratio : UNKNOWN_RATIO);
  });
  return columns;
};

/**
 * Lays photos out as the profile wall: ordinary photos fill columns, panoramas run across the
 * full width. A panorama waits until at least two rows' worth of photos sit above it, so it never
 * cuts in after one or two photos and leaves a column standing empty. Panoramas still waiting at
 * the end close the wall.
 * @param photos photos in display order
 * @param columns how many columns ordinary photos are set in; 1 stacks them
 * @returns the blocks from top to bottom
 */
export const wallBlocks = <T extends WallPhoto>(
  photos: readonly T[],
  columns: number,
): WallBlock<T>[] => {
  const count = Math.max(1, Math.floor(columns));
  const blocks: WallBlock<T>[] = [];
  let run: T[] = [];
  const waiting: T[] = [];
  const flush = () => {
    if (run.length) blocks.push({ kind: 'columns', columns: intoColumns(run, count) });
    run = [];
  };

  photos.forEach(photo => {
    if (isWide(photo)) waiting.push(photo);
    else run.push(photo);
    if (waiting.length && (count === 1 || run.length >= count * 2)) {
      flush();
      waiting.splice(0).forEach(wide => blocks.push({ kind: 'wide', photo: wide }));
    }
  });
  flush();
  waiting.forEach(wide => blocks.push({ kind: 'wide', photo: wide }));
  return blocks;
};
