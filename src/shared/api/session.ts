import { ApiError, callApi } from './client';

/**
 * `unavailable`: this deployment has no accounts. `unreachable`: the server did not answer, as
 * when an installed app opens offline. Framing works in every state.
 */
export type SessionState =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'unreachable' }
  | { status: 'signed-out' }
  | { status: 'signed-in'; email: string };

let state: SessionState = { status: 'loading' };
let reading: Promise<SessionState> | undefined;
const listeners = new Set<() => void>();

const change = (next: SessionState) => {
  state = next;
  listeners.forEach(listener => listener());
};

// Offline, the server cannot say who this is. A visitor who was signed out on the last visit still
// is — signing in needs the server — and keeps working with the records in this browser.
const SIGNED_OUT_KEY = 'stockroll:signed-out';

const remember = (signedOut: boolean) => {
  try {
    if (signedOut) localStorage.setItem(SIGNED_OUT_KEY, '1');
    else localStorage.removeItem(SIGNED_OUT_KEY);
  } catch {
    // Without storage there are no records in this browser either.
  }
};

const wasSignedOut = () => {
  try {
    return localStorage.getItem(SIGNED_OUT_KEY) !== null;
  } catch {
    return false;
  }
};

/**
 * Forgets that the last visit was signed out. Called before leaving for Google: if the server
 * cannot be reached on the way back, someone who just signed in must not be taken for a visitor.
 */
export const expectSignIn = () => remember(false);

const ask = async (): Promise<SessionState> => {
  try {
    const answer = await callApi<{ user: { email: string } } | null>('auth/get-session');
    remember(!answer);
    return answer ? { status: 'signed-in', email: answer.user.email } : { status: 'signed-out' };
  } catch (error) {
    const missing = error instanceof ApiError && error.status === 503;
    return { status: missing ? 'unavailable' : 'unreachable' };
  }
};

/**
 * Reads the session. The server is asked once per page load and every caller shares the answer;
 * it is asked again only while it could not be reached. A visitor known to be signed out stays so
 * without the server.
 * @returns the session state, never `loading`
 */
export const readSession = (): Promise<SessionState> => {
  reading ??= ask().then(answer => {
    const unreachable = answer.status === 'unreachable';
    if (unreachable) reading = undefined;
    const next: SessionState = unreachable && wasSignedOut() ? { status: 'signed-out' } : answer;
    change(next);
    return next;
  });
  return reading;
};

/**
 * Gives the last known session state without asking the server.
 * @returns the state, `loading` before the first answer
 */
export const sessionState = () => state;

/**
 * Follows the session state.
 * @param listener called after every change
 * @returns a function that stops following
 */
export const onSessionChange = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/**
 * Records that there is no session any more: the user signed out, or the server refused a request
 * because the session ended elsewhere.
 */
export const markSignedOut = () => {
  const next: SessionState = { status: 'signed-out' };
  reading = Promise.resolve(next);
  remember(true);
  if (state.status !== 'signed-out') change(next);
};

/**
 * Runs a callback whenever the user turns out to be signed in or out after having been the other.
 * The first answer of a page load is not a change: whatever needs it waits for `readSession`.
 * @param callback invoked after the session changed
 * @returns a function that stops listening
 */
export const onAuthChange = (callback: () => void) => {
  let before = state.status;
  return onSessionChange(() => {
    const changed = before !== 'loading' && before !== state.status;
    before = state.status;
    if (changed) callback();
  });
};

// An installed app that opened offline picks its session up when the connection returns.
if (typeof window !== 'undefined')
  window.addEventListener('online', () => {
    if (state.status === 'unreachable') void readSession();
  });
