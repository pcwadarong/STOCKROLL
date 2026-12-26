import { callAsAccount } from '@/shared/api/session';
import { resizeImage } from '@/shared/lib/resize-image';

import type { Recipe } from '../model/recipe';

/** Most example photos one recipe holds. Same as `MAX_PHOTOS` in `worker/recipe-photos.ts`. */
export const RECIPE_PHOTO_LIMIT = 6;

/** Sharp across a wide desktop screen, still far below an original. */
const LONG_EDGE = 2048;
/** Same as the server's limit (`worker/recipe-photos.ts`), which refuses anything larger. */
const MAX_BYTES = 2 * 1024 * 1024;
/** Tried when the default quality leaves a very detailed photo above the limit. */
const FALLBACK_QUALITY = 0.6;

const endpoint = (path: string) =>
  `recipe-photos/${path.split('/').map(encodeURIComponent).join('/')}`;

type Answer = { photoPaths: string[] };

const prepare = async (file: Blob) => {
  const photo = await resizeImage(file, { maxLongEdge: LONG_EDGE });
  if (photo.size <= MAX_BYTES) return photo;
  const smaller = await resizeImage(file, { maxLongEdge: LONG_EDGE, quality: FALLBACK_QUALITY });
  if (smaller.size <= MAX_BYTES) return smaller;
  throw new Error('This photo is too large to store even after resizing. Try another one.');
};

/**
 * Adds an example photo after the ones a recipe has.
 *
 * This is the only place an image leaves the device, and only because the user chose a file for
 * it. The original is never sent: it is shrunk and re-encoded first (`resizeImage`), which drops
 * all metadata including GPS.
 * @param recipeId an already saved recipe owned by the signed-in user
 * @param file image the user picked
 * @returns the recipe's new `photoPaths`
 * @throws when signed out, the recipe does not exist or is full, the photo is too large or a
 *   request fails
 */
export const uploadRecipePhoto = async (recipeId: string, file: Blob) => {
  const body = await prepare(file);
  const { photoPaths } = await callAsAccount<Answer>(endpoint(recipeId), { method: 'PUT', body });
  return photoPaths;
};

/**
 * Removes one example photo. The others keep their order. Deleting the recipe itself removes its
 * photos too, so this is not needed before that.
 * @param path an entry of the recipe's `photoPaths`
 * @returns the recipe's new `photoPaths`
 * @throws when signed out or the request fails. It can be repeated with the same path
 */
export const removeRecipePhoto = async (path: string) =>
  (await callAsAccount<Answer>(endpoint(path), { method: 'DELETE' })).photoPaths;

/**
 * Puts a recipe's example photos in a new order. The first one is its cover.
 * @param recipeId recipe the photos belong to
 * @param photoPaths the same entries as the recipe's `photoPaths`, in the new order
 * @returns the recipe's new `photoPaths`
 * @throws when signed out, the request fails, or the photos changed meanwhile
 */
export const moveRecipePhotos = async (recipeId: string, photoPaths: readonly string[]) =>
  (
    await callAsAccount<Answer>(endpoint(recipeId), {
      method: 'PATCH',
      body: { photoPaths },
    })
  ).photoPaths;

/**
 * Gives the address of one example photo. Only the owner's signed-in browser gets an image from it.
 * @param path an entry of the recipe's `photoPaths`
 * @returns the address, or undefined when there is no photo
 */
export const recipePhotoUrl = (path: string | null | undefined) =>
  path ? `/api/recipe-photos/${path}` : undefined;

/**
 * Gives the address of a recipe's cover: its first example photo.
 * @param recipe recipe to show; only `photoPaths` is read
 * @returns the address, or undefined when the recipe has no photo
 */
export const recipeCoverUrl = (recipe: Pick<Recipe, 'photoPaths'>) =>
  recipePhotoUrl(recipe.photoPaths?.[0]);
