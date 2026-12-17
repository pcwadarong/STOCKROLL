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
  | { status: 'signed-in'; id: string; email: string };

let state: SessionState = { status: 'loading' };
let reading: Promise<SessionState> | undefined;
const listeners = new Set<() => void>();

let lastAccount: string | undefined;
let switches = 0;

const change = (next: SessionState) => {
  state = next;
  if (next.status === 'signed-in') {
    if (lastAccount && lastAccount !== next.id) switches += 1;
    lastAccount = next.id;
  }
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

/** Remembers an answer once it is accepted: one that came too late must not count next time. */
const rememberAnswer = ({ status }: SessionState) => {
  if (status === 'signed-in' || status === 'signed-out') remember(status === 'signed-out');
};

const ask = async (): Promise<SessionState> => {
  try {
    const answer = await callApi<{ user: { id: string; email: string } } | null>(
      'auth/get-session',
    );
    if (!answer) return { status: 'signed-out' };
    return { status: 'signed-in', id: answer.user.id, email: answer.user.email };
  } catch (error) {
    const missing = error instanceof ApiError && error.status === 503;
    return { status: missing ? 'unavailable' : 'unreachable' };
  }
};

/**
 * Reads the session. Every caller shares one answer; the server is asked again only while it could
 * not be reached, and by `recheckSession`. A visitor known to be signed out stays so without the
 * server.
 * @returns the session state, never `loading`
 */
export const readSession = (): Promise<SessionState> => {
  reading ??= ask().then(answer => {
    const unreachable = answer.status === 'unreachable';
    if (unreachable) reading = undefined;
    rememberAnswer(answer);
    const next: SessionState = unreachable && wasSignedOut() ? { status: 'signed-out' } : answer;
    change(next);
    return next;
  });
  return reading;
};

const accountOf = (session: SessionState) =>
  session.status === 'signed-in' ? session.id : undefined;

/**
 * Asks the server again, because another tab may have signed out or switched accounts. Nothing is
 * announced unless the answer differs, and a server that cannot be reached leaves the state as it
 * was: a dropped connection must not close a form someone is filling in.
 */
export const recheckSession = async () => {
  const before = state;
  // The first answer is still on its way, or this deployment has no accounts at all.
  if (before.status === 'loading' || before.status === 'unavailable') return;
  const next = await ask();
  // Signed out or answered elsewhere while this was on its way, which makes it the older answer.
  if (state !== before || next.status === 'unreachable') return;
  reading = Promise.resolve(next);
  rememberAnswer(next);
  if (next.status !== before.status || accountOf(next) !== accountOf(before)) change(next);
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
 * Counts how often a different account took over while the page was open. What is on screen then
 * belongs to the previous one, so it has to be opened afresh.
 * @returns the count, 0 until it first happens
 */
export const accountSwitches = () => switches;

/**
 * Calls the server about the signed-in account's records or photos. The account this page knows
 * goes along, so the server can refuse when the browser has switched to another one since.
 * @param path path under `/api/`
 * @param init see `callApi`
 * @returns the JSON answer
 * @throws as `callApi` does. The session is brought up to date when that was the reason
 */
export const callAsAccount: typeof callApi = async (path, init) => {
  const session = state;
  const account = accountOf(session);
  try {
    return await callApi(path, {
      ...init,
      ...(account && { headers: { ...init?.headers, 'X-Account-Id': account } }),
    });
  } catch (error) {
    // A late answer about an earlier session says nothing about the one that replaced it.
    if (error instanceof ApiError && error.status === 401 && state === session) markSignedOut();
    if (error instanceof ApiError && error.status === 412) await recheckSession();
    throw error;
  }
};

/**
 * Runs a callback whenever the user turns out to be signed in, signed out or on another account
 * after having been something else. The first answer of a page load is not a change: whatever needs
 * it waits for `readSession`.
 * @param callback invoked after the session changed
 * @returns a function that stops listening
 */
export const onAuthChange = (callback: () => void) => {
  let before = state;
  return onSessionChange(() => {
    const changed =
      before.status !== 'loading' &&
      (before.status !== state.status || accountOf(before) !== accountOf(state));
    before = state;
    if (changed) callback();
  });
};

if (typeof window !== 'undefined') {
  // An installed app that opened offline picks its session up when the connection returns.
  window.addEventListener('online', () => {
    if (state.status === 'unreachable') void readSession();
  });
  // Accounts are switched in another tab, so coming back to this one is when it may be out of date.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void recheckSession();
  });
}
