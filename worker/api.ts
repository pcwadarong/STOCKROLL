import { createAuth, hasAuth } from './auth';
import type { Env } from './env';
import { HttpError, json } from './http';
import { deletePhotoFile, handleRecipePhotos } from './recipe-photos';
import { handleRecords } from './records';

const route = async (request: Request, env: Env): Promise<Response> => {
  // Framing works without accounts, so a deployment without them is a normal state to report.
  if (!hasAuth(env)) throw new HttpError(503, 'Accounts are not set up on this deployment');

  const url = new URL(request.url);
  const [area, ...path] = url.pathname.split('/').slice(2).filter(Boolean);
  const auth = createAuth(env, url.origin);
  if (area === 'auth') return auth.handler(request);

  // The session cookie is SameSite=Lax already. This also refuses other subdomains of the same
  // site, which that rule lets through.
  const site = request.headers.get('Sec-Fetch-Site');
  if (request.method !== 'GET' && site && site !== 'same-origin')
    throw new HttpError(403, 'Requests from other sites are not allowed');

  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) throw new HttpError(401, 'Sign in to use your records');
  const userId = session.user.id;

  if (area === 'records') {
    const [table, id] = path;
    // The photo goes first. If that fails the recipe is kept, and deleting it can be tried again;
    // a file without a recipe could no longer be found from the app.
    if (request.method === 'DELETE' && table === 'recipes' && id && env.PHOTOS)
      await deletePhotoFile(env.PHOTOS, userId, id);
    return json(await handleRecords(request, path, env.DB, userId));
  }
  if (area === 'recipe-photos') {
    if (!env.PHOTOS) throw new HttpError(503, 'Photo storage is not set up on this deployment');
    return handleRecipePhotos(request, path, { db: env.DB, photos: env.PHOTOS }, userId);
  }
  throw new HttpError(404, 'Not found');
};

/**
 * Serves everything under `/api/`.
 * @param request the request
 * @param env Worker bindings
 * @returns the answer; a failure is `{ error }` with a matching status
 */
export const handleApi = async (request: Request, env: Env): Promise<Response> => {
  try {
    return await route(request, env);
  } catch (error) {
    if (error instanceof HttpError) return json({ error: error.message }, error.status);
    console.error(error);
    return json({ error: 'Something went wrong' }, 500);
  }
};
