import { type AuthEnv, createAuth, hasAuth } from './auth';
import type { Env } from './env';
import { HttpError, json } from './http';
import { handleImport } from './import';
import { logRequest } from './log';
import { handleRecipePhotos, removePhoto } from './recipe-photos';
import { handleRecords } from './records';

/** Answers a request about the records or photos of a signed-in account. */
const serve = async (
  request: Request,
  env: Env & AuthEnv,
  [area, ...path]: readonly string[],
  userId: string,
): Promise<Response> => {
  if (area === 'records') {
    const [table, id, ...rest] = path;
    // The photo goes first. If that fails the recipe is kept, and deleting it can be tried again;
    // a file without a recipe could no longer be found from the app.
    const deletesRecipe =
      request.method === 'DELETE' && table === 'recipes' && id && rest.length === 0;
    if (deletesRecipe && env.PHOTOS)
      await removePhoto({ db: env.DB, photos: env.PHOTOS }, userId, id);
    return json(await handleRecords(request, path, env.DB, userId));
  }
  if (area === 'import' && path.length === 0)
    return json(await handleImport(request, env.DB, userId));
  if (area === 'recipe-photos') {
    if (!env.PHOTOS) throw new HttpError(503, 'Photo storage is not set up on this deployment');
    return handleRecipePhotos(request, path, { db: env.DB, photos: env.PHOTOS }, userId);
  }
  throw new HttpError(404, 'Not found');
};

const route = async (request: Request, env: Env): Promise<Response> => {
  // Framing works without accounts, so a deployment without them is a normal state to report.
  if (!hasAuth(env)) throw new HttpError(503, 'Accounts are not set up on this deployment');

  const url = new URL(request.url);
  const path = url.pathname.split('/').slice(2).filter(Boolean);
  const auth = createAuth(env, url.origin);
  if (path[0] === 'auth') return auth.handler(request);

  // The session cookie is SameSite=Lax already. This also refuses other subdomains of the same
  // site, which that rule lets through.
  const site = request.headers.get('Sec-Fetch-Site');
  if (request.method !== 'GET' && site && site !== 'same-origin')
    throw new HttpError(403, 'Requests from other sites are not allowed');

  const { headers, response: session } = await auth.api.getSession({
    headers: request.headers,
    returnHeaders: true,
  });
  if (!session) throw new HttpError(401, 'Sign in to use your records');

  const response = await serve(request, env, path, session.user.id);
  // Reading the session may extend it. Without the new cookie the browser would still drop it on
  // the old date and sign out someone who never stopped using the app.
  for (const cookie of headers.getSetCookie()) response.headers.append('Set-Cookie', cookie);
  return response;
};

/**
 * Serves everything under `/api/`.
 * @param request the request
 * @param env Worker bindings
 * @returns the answer; a failure is `{ error }` with a matching status
 */
export const handleApi = async (request: Request, env: Env): Promise<Response> => {
  const startedAt = Date.now();
  try {
    const response = await route(request, env);
    logRequest(request, response, startedAt);
    return response;
  } catch (error) {
    const expected = error instanceof HttpError;
    // The line below only says that it failed. The stack is what tells where.
    if (!expected) console.error(error);
    const message = expected ? error.message : 'Something went wrong';
    const response = json({ error: message }, expected ? error.status : 500);
    logRequest(request, response, startedAt, message);
    return response;
  }
};
