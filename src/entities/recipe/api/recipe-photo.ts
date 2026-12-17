import { callAsAccount } from '@/shared/api/session';
import { resizeImage } from '@/shared/lib/resize-image';

import type { Recipe } from '../model/recipe';

/** Same as the server's limit (`worker/recipe-photos.ts`), which refuses anything larger. */
const MAX_BYTES = 1024 * 1024;
/** Tried when the default quality leaves a very detailed photo above the limit. */
const FALLBACK_QUALITY = 0.6;

const endpoint = (recipeId: string) => `recipe-photos/${encodeURIComponent(recipeId)}`;

const prepare = async (file: Blob) => {
  const photo = await resizeImage(file);
  if (photo.size <= MAX_BYTES) return photo;
  const smaller = await resizeImage(file, { quality: FALLBACK_QUALITY });
  if (smaller.size <= MAX_BYTES) return smaller;
  throw new Error('This photo is too large to store even after resizing. Try another one.');
};

/**
 * Attaches an example photo to a recipe, replacing the one it had.
 *
 * This is the only place an image leaves the device, and only because the user chose a file for
 * it. The original is never sent: it is shrunk and re-encoded first (`resizeImage`), which drops
 * all metadata including GPS.
 * @param recipeId an already saved recipe owned by the signed-in user
 * @param file image the user picked
 * @returns the recipe's new `photoPath`
 * @throws when signed out, the recipe does not exist, the photo is too large or a request fails
 */
export const uploadRecipePhoto = async (recipeId: string, file: Blob) => {
  const body = await prepare(file);
  const { photoPath } = await callAsAccount<{ photoPath: string }>(endpoint(recipeId), {
    method: 'PUT',
    body,
  });
  return photoPath;
};

/**
 * Removes a recipe's example photo. Does nothing when the recipe has none. Deleting the recipe
 * itself removes its photo too, so this is not needed before that.
 * @param recipe recipe whose photo should go; only `id` and `photoPath` are read
 * @throws when signed out or the request fails. It can be repeated with the same recipe
 */
export const removeRecipePhoto = async (recipe: Pick<Recipe, 'id' | 'photoPath'>) => {
  if (recipe.photoPath) await callAsAccount(endpoint(recipe.id), { method: 'DELETE' });
};

/**
 * Gives the address of a recipe's example photo. Only the owner's signed-in browser gets an image
 * from it.
 * @param path the recipe's `photoPath`
 * @returns the address, or undefined when the recipe has no photo
 */
export const recipePhotoUrl = (path: string | null | undefined) =>
  path ? `/api/recipe-photos/${path}` : undefined;
