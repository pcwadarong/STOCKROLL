import type { D1Database, R2Bucket } from '@cloudflare/workers-types';

import { HttpError, json } from './http';

/** An original straight from a camera is far above this; the app's resized copy is well below. */
const MAX_BYTES = 2 * 1024 * 1024;

/** Same as `RECIPE_PHOTO_LIMIT` in the app. Example photos for remembering a look, not an album. */
export const MAX_PHOTOS = 6;

const FULL = `A recipe holds up to ${MAX_PHOTOS} photos. Remove one first`;

const isJpeg = (bytes: Uint8Array) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

/** Every upload gets a file of its own, so adding and removing at once never share one. */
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

type Changed = { found: boolean; before: readonly string[]; after: readonly string[] };

const sameList = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((path, at) => path === b[at]);

/**
 * Rewrites a recipe's list of photos. The row is changed only while it still holds the list that
 * was read, so of two requests that take the same photo out, only one learns it did, and only
 * that one deletes the file.
 * @param change gives the new list from the current one. It may throw an HttpError to refuse
 */
const changePaths = async (
  db: D1Database,
  userId: string,
  recipeId: string,
  change: (paths: readonly string[]) => readonly string[],
): Promise<Changed> => {
  for (let tries = 0; tries < MAX_TRIES; tries += 1) {
    const row = await db
      .prepare('select photo_paths from recipes where user_id = ? and id = ?')
      .bind(userId, recipeId)
      .first<{ photo_paths: string }>();
    if (!row) return { found: false, before: [], after: [] };
    const before = JSON.parse(row.photo_paths) as string[];
    const after = change(before);
    if (sameList(before, after)) return { found: true, before, after };
    const { meta } = await db
      .prepare(
        'update recipes set photo_paths = ?, updated_at = ? where user_id = ? and id = ? and photo_paths = ?',
      )
      .bind(JSON.stringify(after), new Date().toISOString(), userId, recipeId, row.photo_paths)
      .run();
    if (meta.changes > 0) return { found: true, before, after };
  }
  throw new HttpError(409, 'These photos are being changed elsewhere. Try again');
};

/**
 * Takes photos out of a recipe, then deletes their files. The row goes first, so the recipe never
 * points at a missing file. When the files cannot be deleted, the photos are put back where they
 * were, so they are still shown and can be removed again.
 */
const takeOut = async (
  { db, photos }: Bindings,
  userId: string,
  recipeId: string,
  keep: (path: string) => boolean,
) => {
  const { before, after } = await changePaths(db, userId, recipeId, paths => paths.filter(keep));
  const removed = before.filter(path => !after.includes(path));
  if (removed.length === 0) return after;
  try {
    await photos.delete(removed.map(path => keyOf(userId, path)));
  } catch (error) {
    // Only the row knows the files' names. Photos added or moved meanwhile stay as they are, so
    // this can go past MAX_PHOTOS; one photo too many beats a file nothing points at.
    await changePaths(db, userId, recipeId, paths =>
      removed.reduce<readonly string[]>((list, path) => {
        if (list.includes(path)) return list;
        const at = Math.min(before.indexOf(path), list.length);
        return [...list.slice(0, at), path, ...list.slice(at)];
      }, paths),
    );
    throw error;
  }
  return after;
};

/**
 * Removes every example photo of a recipe, as the first step of deleting it.
 * @param bindings database and bucket
 * @param userId account that owns the recipe
 * @param recipeId recipe the photos belong to
 */
export const removePhotos = async (bindings: Bindings, userId: string, recipeId: string) => {
  await takeOut(bindings, userId, recipeId, () => false);
};

/**
 * Deletes every file left under a recipe that no longer exists: one uploaded while the recipe was
 * being deleted, or a removed one that could not be deleted at the time.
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

const readOrder = async (request: Request) => {
  const body: unknown = await request.json().catch(() => undefined);
  const order = (body as { photoPaths?: unknown } | undefined)?.photoPaths;
  if (!Array.isArray(order) || !order.every(path => typeof path === 'string'))
    throw new HttpError(400, 'Send the photos in their new order');
  return order as string[];
};

/** True when `next` holds the same photos as `paths`, each once, in any order. */
const isReorder = (paths: readonly string[], next: readonly string[]) =>
  next.length === paths.length &&
  new Set(next).size === next.length &&
  next.every(path => paths.includes(path));

const add = async (
  { db, photos }: Bindings,
  userId: string,
  recipeId: string,
  request: Request,
) => {
  const row = await db
    .prepare('select photo_paths from recipes where user_id = ? and id = ?')
    .bind(userId, recipeId)
    .first<{ photo_paths: string }>();
  // Checked before storing: an unknown or foreign recipe must not leave a file behind.
  if (!row) throw new HttpError(404, 'Save the recipe before attaching a photo');
  if ((JSON.parse(row.photo_paths) as string[]).length >= MAX_PHOTOS)
    throw new HttpError(409, FULL);
  const bytes = await readPhoto(request);
  const photoPath = `${recipeId}/${crypto.randomUUID()}`;
  const key = keyOf(userId, photoPath);
  await photos.put(key, bytes, { httpMetadata: { contentType: 'image/jpeg' } });
  const { found, after } = await changePaths(db, userId, recipeId, paths => {
    // Checked again: another upload may have filled the recipe meanwhile.
    if (paths.length >= MAX_PHOTOS) throw new HttpError(409, FULL);
    return [...paths, photoPath];
  }).catch(async (error: unknown) => {
    // After any other failure the row may hold the new path already, so the file stays.
    if (error instanceof HttpError) await photos.delete(key);
    throw error;
  });
  if (!found) {
    await photos.delete(key);
    throw new HttpError(404, 'The recipe was deleted');
  }
  return after;
};

/**
 * Serves `/api/recipe-photos/{recipeId}`: PUT adds a photo at the end, PATCH puts the photos in a
 * new order (`{ photoPaths }`), DELETE removes them all. With the version from a `photoPaths` entry
 * after the id, GET returns the image and DELETE removes that one. The bucket has no public address.
 * @param request the request
 * @param path path segments after `/api/recipe-photos/`
 * @param bindings database and bucket
 * @param userId account from the session — never from the request
 * @returns the image, or the recipe's new `photoPaths`
 * @throws HttpError when the recipe or photo is not this account's, the recipe is full, or the
 *   file or order is not acceptable
 */
export const handleRecipePhotos = async (
  request: Request,
  [recipeId = '', version = '', ...rest]: readonly string[],
  { db, photos }: Bindings,
  userId: string,
): Promise<Response> => {
  if (rest.length > 0) throw new HttpError(404, 'Not found');
  const photoPath = `${recipeId}/${version}`;
  switch (`${request.method} ${version ? 'photo' : 'recipe'}`) {
    case 'GET photo': {
      const photo = await photos.get(keyOf(userId, photoPath));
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

    case 'PUT recipe':
      return json({ photoPaths: await add({ db, photos }, userId, recipeId, request) });

    case 'PATCH recipe': {
      const order = await readOrder(request);
      const { after } = await changePaths(db, userId, recipeId, paths => {
        if (!isReorder(paths, order))
          throw new HttpError(409, 'The photos changed meanwhile. Reload and try again');
        return order;
      });
      return json({ photoPaths: after });
    }

    case 'DELETE photo':
      return json({
        photoPaths: await takeOut({ db, photos }, userId, recipeId, path => path !== photoPath),
      });

    case 'DELETE recipe':
      return json({ photoPaths: await takeOut({ db, photos }, userId, recipeId, () => false) });

    default:
      throw new HttpError(405, 'Method not allowed');
  }
};
