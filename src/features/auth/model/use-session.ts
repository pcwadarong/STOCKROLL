import { useEffect, useState, useSyncExternalStore } from 'react';

import { callApi } from '@/shared/api/client';
import {
  accountSwitches,
  expectSignIn,
  markSignedOut,
  onSessionChange,
  readSession,
  sessionState,
} from '@/shared/api/session';

export type { SessionState } from '@/shared/api/session';

/**
 * Tracks the current session.
 * Framing works without an account, so a deployment without accounts (`unavailable`) is a normal
 * state, not an error.
 * @returns the session state plus sign-in and sign-out actions
 */
export const useSession = () => {
  const state = useSyncExternalStore(onSessionChange, sessionState);
  const [error, setError] = useState('');

  useEffect(() => {
    void readSession();
  }, []);

  /** Starts the Google sign-in. The page navigates away on success. */
  const signInWithGoogle = async () => {
    setError('');
    try {
      const { url } = await callApi<{ url: string }>('auth/sign-in/social', {
        method: 'POST',
        // Cancelling on Google's page comes back to the app too, as someone who is signed out.
        body: { provider: 'google', callbackURL: '/', errorCallbackURL: '/' },
      });
      expectSignIn();
      window.location.assign(url);
    } catch {
      setError('Sign-in failed. Please try again.');
    }
  };

  /** Signs out on this device only. */
  const signOut = async () => {
    setError('');
    try {
      await callApi('auth/sign-out', { method: 'POST', body: {} });
      markSignedOut();
    } catch {
      setError('Sign-out failed. Please try again.');
    }
  };

  return { state, error, signInWithGoogle, signOut };
};

/**
 * Tells when another account took over while the page was open. Used as a `key`, it opens the
 * screens afresh, so one account's records and half-filled forms never carry over to the next.
 * @returns a number that changes with every switch
 */
export const useAccountSwitches = () => useSyncExternalStore(onSessionChange, accountSwitches);
