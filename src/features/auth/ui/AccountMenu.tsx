import { Text } from '@seed-design/react';
import { Link } from 'react-router';

import { Button } from '@/shared/ui/Button';

import { useSession } from '../model/use-session';

import * as css from './AccountMenu.css';

/**
 * Sign-in entry point for the title bar.
 * Shows a Google sign-in button when signed out, and the account email, leading to the Me
 * screen, with a sign-out button when signed in. Renders nothing while the session is unknown or when there are no accounts.
 */
export const AccountMenu = () => {
  const { state, error, signInWithGoogle, signOut } = useSession();

  if (state.status !== 'signed-in' && state.status !== 'signed-out') return null;

  return (
    <div className={css.root}>
      {error && (
        <Text role="alert" textStyle="t3Regular">
          {error}
        </Text>
      )}
      {state.status === 'signed-in' ? (
        <>
          <Link to="/me" className={css.email}>
            <Text textStyle="t3Regular">{state.email}</Text>
          </Link>
          <Button variant="inverse" size="small" onClick={() => void signOut()}>
            Sign out
          </Button>
        </>
      ) : (
        <Button
          variant="inverse"
          size="small"
          aria-label="Sign in with Google"
          onClick={() => void signInWithGoogle()}
        >
          Sign in
        </Button>
      )}
    </div>
  );
};
