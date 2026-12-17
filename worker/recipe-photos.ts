import type { D1Database, R2Bucket } from '@cloudflare/workers-types';

import { HttpError, json } from './http';

/** An original straight from a camera is far above this; the app's resized copy is well below. */
const MAX_BYTES = 1024 * 1024;

const isJpeg = (bytes: Uint8Array) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

/** One fixed key per recipe is what makes "one photo per recipe" hold: an upload replaces. */
const keyOf = (userId: string, recipeId: string) => `${userId}/${recipeId}.jpg`;

const readPhoto = async (request: Request) => {
  if (request.headers.get('Content-Type') !== 'image/jpeg')
    throw new HttpError(415, 'Only JPEG photos can be stored');
  // Refused before reading when the size is announced, and checked again because it can be wrong.
  if (Number(request.headers.get('Content-Length')) > MAX_BYTES)
    throw new HttpError(413, 'This photo is too large to store');
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length > MAX_BYTES) throw new HttpError(413, 'This photo is too large to store');
  if (!isJpeg(bytes)) throw new HttpError(415, 'Only JPEG photos can be stored');
  return bytes;
};

type Bindings = { db: D1Database; photos: R2Bucket };

/** Points the recipe at a photo, or at none. False when this account has no such recipe. */
const setPath = async (
  db: D1Database,
  userId: string,
  recipeId: string,
  photoPath: string | null,
) => {
  const { meta } = await db
    .prepare('update recipes set photo_path = ?, updated_at = ? where user_id = ? and id = ?')
    .bind(photoPath, new Date().toISOString(), userId, recipeId)
    .run();
  return meta.changes > 0;
};

/**
 * Removes a recipe's example photo, if there is one. The row goes first: if the second step fails,
 * the recipe shows no photo rather than a broken one, and removing it can be tried again.
 * @param bindings database and bucket
 * @param userId account that owns the recipe
 * @param recipeId recipe the photo belongs to
 */
export const removePhoto = async ({ db, photos }: Bindings, userId: string, recipeId: string) => {
  await setPath(db, userId, recipeId, null);
  await photos.delete(keyOf(userId, recipeId));
};

/**
 * Serves `/api/recipe-photos/{recipeId}`: PUT attaches or replaces, DELETE removes, and GET (with
 * the version from `photoPath` after the id) returns the image. The bucket has no public address.
 * @param request the request
 * @param path path segments after `/api/recipe-photos/`
 * @param bindings database and bucket
 * @param userId account from the session — never from the request
 * @returns the image, or the recipe's new `photoPath`
 * @throws HttpError when the recipe or photo is not this account's, or the file is not acceptable
 */
export const handleRecipePhotos = async (
  request: Request,
  [recipeId = '']: readonly string[],
  { db, photos }: Bindings,
  userId: string,
): Promise<Response> => {
  const key = keyOf(userId, recipeId);

  switch (request.method) {
    case 'GET': {
      const photo = await photos.get(key);
      if (!photo) throw new HttpError(404, 'Photo not found');
      const headers = {
        'Content-Type': 'image/jpeg',
        'X-Content-Type-Options': 'nosniff',
        // Asked for again on every view, so a copy left in the browser is not shown after sign-out.
        'Cache-Control': 'private, no-cache',
        ETag: photo.httpEtag,
      };
      if (request.headers.get('If-None-Match') === photo.httpEtag)
        return new Response(null, { status: 304, headers });
      return new Response(await photo.arrayBuffer(), { headers });
    }

    case 'PUT': {
      const owned = await db
        .prepare('select id from recipes where user_id = ? and id = ?')
        .bind(userId, recipeId)
        .first();
      // Checked before storing: an unknown or foreign recipe must not leave a file behind.
      if (!owned) throw new HttpError(404, 'Save the recipe before attaching a photo');
      await photos.put(key, await readPhoto(request), {
        httpMetadata: { contentType: 'image/jpeg' },
      });
      // The version changes the image's address, so a replaced photo is not shown from memory.
      const photoPath = `${recipeId}/${crypto.randomUUID()}`;
      if (!(await setPath(db, userId, recipeId, photoPath))) {
        await photos.delete(key);
        throw new HttpError(404, 'The recipe was deleted');
      }
      return json({ photoPath });
    }

    case 'DELETE':
      await removePhoto({ db, photos }, userId, recipeId);
      return json({ photoPath: null });

    default:
      throw new HttpError(405, 'Method not allowed');
  }
};
