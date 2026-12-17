import { Button } from '@/shared/ui/Button';
import { ErrorText } from '@/shared/ui/ErrorText';

import { useGuestRecordCount } from '../model/use-guest-records';
import { useSession } from '../model/use-session';

import * as css from './GuestNotice.css';

/**
 * Tells a visitor without an account where the records of a list are kept, with the way to keep
 * them for good. Before the first record it only points to signing in, for someone who expected to
 * find records here. Renders nothing when signed in.
 */
export const GuestNotice = () => {
  const { state, error, signInWithGoogle } = useSession();
  const count = useGuestRecordCount();
  const canSignIn = state.status === 'signed-out';

  if (!canSignIn && (state.status !== 'unavailable' || count === 0)) return null;

  return (
    <>
      <aside className={css.root} aria-label="Where your records are kept">
        <p className={css.text}>
          {count === 0
            ? 'Have an account? Sign in to see your records.'
            : canSignIn
              ? // "On this device": signing in elsewhere cannot reach what only this browser holds.
                'Saved only in this browser. Sign in on this device to keep your records and use them on your other devices.'
              : 'Saved only in this browser.'}
        </p>
        {canSignIn && (
          <Button size="small" onClick={() => void signInWithGoogle()}>
            Sign in with Google
          </Button>
        )}
      </aside>
      {error && <ErrorText>{error}</ErrorText>}
    </>
  );
};
