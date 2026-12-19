import exifr from 'exifr';

import { parseFujiMakerNote } from '../model/fuji-maker-note';
import type { ParsedRecipeText } from '../model/parse-recipe-text';

/**
 * Reads the recipe a Fujifilm photo was shot with. The file is read on the device and goes
 * nowhere; only the maker note is taken from it, not the location or the camera's serial number.
 * @param file photo picked by the user
 * @returns the settings the camera recorded, or undefined when the photo holds none — another
 *   camera's, or a copy saved by an editor, which drops them
 */
export const readRecipePhoto = async (file: Blob): Promise<ParsedRecipeText | undefined> => {
  // Read whole, not as a Blob: exifr would look at the head of the file only (see `readExif`).
  const buffer = await file.arrayBuffer();
  const raw: unknown = await exifr.parse(buffer, { pick: ['MakerNote'] }).catch(() => undefined);
  const note = (raw as { makerNote?: unknown } | undefined)?.makerNote;
  if (!(note instanceof Uint8Array)) return undefined;
  const parsed = parseFujiMakerNote(note);
  return Object.keys(parsed.settings).length + parsed.unread.length > 0 ? parsed : undefined;
};
