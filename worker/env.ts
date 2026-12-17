import type { D1Database, R2Bucket } from '@cloudflare/workers-types';

/**
 * Bindings declared in wrangler.jsonc, and secrets. Everything but `ASSETS` may be missing: a
 * Worker Preview has no database or secrets unless they are set up for it.
 */
export interface Env {
  ASSETS: { fetch(input: URL | Request): Promise<Response> };
  DB?: D1Database;
  PHOTOS?: R2Bucket;
  BETTER_AUTH_SECRET?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
}
