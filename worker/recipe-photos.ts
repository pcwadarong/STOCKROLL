import type { D1Database, R2Bucket } from '@cloudflare/workers-types';

import { HttpError, json } from './http';

/** An original straight from a camera is far above this; the app's resized copy is well below. */
const MAX_BYTES = 1024 * 1024;

const isJpeg = (bytes: Uint8Array) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

/** Every upload gets a file of its own, so replacing and removing at once never share one. */
const keyOf = (userId: string, photoPath: string) => `${userId}/${photoPath}.jpg`;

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

/** Each failed try means another request got through, so running out takes a real pile-up. */
const MAX_TRIES = 5;

/**
 * Points the recipe at another photo, or at none, and tells which one it replaced. Only the request
 * that replaced a photo may delete its file, so the row is changed only while it still holds the
 * path that was read.
 */
const swapPath = async (
  db: D1Database,
  userId: string,
  recipeId: string,
  next: string | null,
): Promise<{ found: boolean; replaced?: string | null }> => {
  for (let tries = 0; tries < MAX_TRIES; tries += 1) {
    const row = await db
      .prepare('select photo_path from recipes where user_id = ? and id = ?')
      .bind(userId, recipeId)
      .first<{ photo_path: string | null }>();
    if (!row) return { found: false };
    if (row.photo_path === next) return { found: true };
    const { meta } = await db
      .prepare(
        'update recipes set photo_path = ?, updated_at = ? where user_id = ? and id = ? and photo_path is ?',
      )
      .bind(next, new Date().toISOString(), userId, recipeId, row.photo_path)
      .run();
    if (meta.changes > 0) return { found: true, replaced: row.photo_path };
  }
  throw new HttpError(409, 'This photo is being changed elsewhere. Try again');
};

/**
 * Removes a recipe's example photo, if there is one. The row goes first, so the recipe never points
 * at a missing file.
 * @param bindings database and bucket
 * @param userId account that owns the recipe
 * @param recipeId recipe the photo belongs to
 */
export const removePhoto = async ({ db, photos }: Bindings, userId: string, recipeId: string) => {
  const { replaced } = await swapPath(db, userId, recipeId, null);
  if (!replaced) return;
  try {
    await photos.delete(keyOf(userId, replaced));
  } catch (error) {
    // Only the row knows the file's name. Put back, the photo is still shown and can be removed
    // again; a photo added meanwhile stays.
    await db
      .prepare(
        'update recipes set photo_path = ? where user_id = ? and id = ? and photo_path is null',
      )
      .bind(replaced, userId, recipeId)
      .run();
    throw error;
  }
};

/**
 * Deletes every file left under a recipe that no longer exists: one uploaded while the recipe was
 * being deleted, or a replaced one that could not be deleted at the time.
 * @param photos bucket
 * @param userId account that owned the recipe
 * @param recipeId the deleted recipe
 */
export const sweepPhotos = async (photos: R2Bucket, userId: string, recipeId: string) => {
  let cursor: string | undefined;
  do {
    // One answer names at most 1,000 files, and one delete takes as many.
    const page = await photos.list({ prefix: `${userId}/${recipeId}/`, cursor });
    if (page.objects.length > 0) await photos.delete(page.objects.map(({ key }) => key));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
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
  [recipeId = '', version = '']: readonly string[],
  { db, photos }: Bindings,
  userId: string,
): Promise<Response> => {
  switch (request.method) {
    case 'GET': {
      const photo = await photos.get(keyOf(userId, `${recipeId}/${version}`));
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
      const bytes = await readPhoto(request);
      const photoPath = `${recipeId}/${crypto.randomUUID()}`;
      const key = keyOf(userId, photoPath);
      await photos.put(key, bytes, { httpMetadata: { contentType: 'image/jpeg' } });
      const { found, replaced } = await swapPath(db, userId, recipeId, photoPath).catch(
        async (error: unknown) => {
          // After any other failure the row may hold the new path already, so the file stays.
          if (error instanceof HttpError) await photos.delete(key);
          throw error;
        },
      );
      if (!found) {
        await photos.delete(key);
        throw new HttpError(404, 'The recipe was deleted');
      }
      // The new photo is in place. A file left behind is not shown, and goes with the recipe.
      if (replaced) await photos.delete(keyOf(userId, replaced)).catch(console.error);
      return json({ photoPath });
    }

    case 'DELETE':
      await removePhoto({ db, photos }, userId, recipeId);
      return json({ photoPath: null });

    default:
      throw new HttpError(405, 'Method not allowed');
  }
};
