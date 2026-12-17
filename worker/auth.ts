import type { D1Database } from '@cloudflare/workers-types';
import { betterAuth } from 'better-auth';

import type { Env } from './env';

/** What sign-in needs. Missing any of it means this deployment has no accounts. */
export type AuthEnv = { DB: D1Database } & Required<
  Pick<Env, 'BETTER_AUTH_SECRET' | 'GOOGLE_CLIENT_ID' | 'GOOGLE_CLIENT_SECRET'>
>;

/**
 * Tells whether this deployment can sign anyone in.
 * @param env Worker bindings
 * @returns true when the database and every sign-in secret are present
 */
export const hasAuth = (env: Env): env is Env & AuthEnv =>
  Boolean(env.DB && env.BETTER_AUTH_SECRET && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);

/**
 * Sets up Better Auth for one request. Google is the only way to sign in.
 * @param env bindings and secrets
 * @param origin origin the app is served from. Google sends the user back to
 *   `{origin}/api/auth/callback/google`, which has to be registered in the Google Cloud console
 * @returns the auth instance: `handler` serves `/api/auth/*`, `api.getSession` reads a session
 */
export const createAuth = (env: AuthEnv, origin: string) =>
  betterAuth({
    database: env.DB,
    baseURL: origin,
    secret: env.BETTER_AUTH_SECRET,
    socialProviders: {
      google: {
        clientId: env.GOOGLE_CLIENT_ID,
        clientSecret: env.GOOGLE_CLIENT_SECRET,
        // Without it Google silently picks the account when the browser has only one, such as a work account.
        prompt: 'select_account',
      },
    },
    // The app never calls Google after sign-in, so the tokens are only kept unreadable.
    account: { encryptOAuthTokens: true },
    // The privacy policy lists what is stored, and IP addresses are not on it.
    advanced: { ipAddress: { disableIpTracking: true } },
  });
