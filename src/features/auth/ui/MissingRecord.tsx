import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { ErrorText } from '@/shared/ui/ErrorText';

import { useSession } from '../model/use-session';

/**
 * Shown in place of a record that was not found. Without an account it only says that this browser
 * does not have it: the address may lead to a record in an account.
 * @param props `what` names one such record, e.g. "recipe"
 */
export const MissingRecord = ({ what }: { what: string }) => {
  const { state, error, signInWithGoogle } = useSession();

  if (state.status !== 'signed-out')
    return <EmptyState title="Not found">This {what} no longer exists.</EmptyState>;

  return (
    <>
      <EmptyState
        title="Not in this browser"
        action={<Button onClick={() => void signInWithGoogle()}>Sign in with Google</Button>}
      >
        If this {what} is in your account, sign in to open it.
      </EmptyState>
      {error && <ErrorText>{error}</ErrorText>}
    </>
  );
};
