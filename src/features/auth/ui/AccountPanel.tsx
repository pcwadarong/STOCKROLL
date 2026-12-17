import { Text } from '@seed-design/react';
import { useState } from 'react';

import { moveGuestRecords } from '@/shared/api/move-guest-records';
import { Button } from '@/shared/ui/Button';
import { ErrorText } from '@/shared/ui/ErrorText';
import { MetaList } from '@/shared/ui/MetaList';
import { Panel } from '@/shared/ui/Panel';

import { recordCount, useGuestRecordCount } from '../model/use-guest-records';
import { useSession } from '../model/use-session';

/**
 * The account as a panel of its own, for the Me screen: who is signed in and a way out, or a way
 * in. The title bar's `AccountMenu` does the same on wide screens.
 */
export const AccountPanel = () => {
  const { state, error, signInWithGoogle, signOut } = useSession();
  const left = useGuestRecordCount();
  const [adding, setAdding] = useState(false);
  const [addFailed, setAddFailed] = useState(false);

  const add = () => {
    setAdding(true);
    setAddFailed(false);
    moveGuestRecords(true)
      .catch(() => setAddFailed(true))
      .finally(() => setAdding(false));
  };

  if (state.status === 'loading') return null;

  return (
    <Panel
      title="Account"
      action={
        state.status === 'signed-in' ? (
          <Button size="small" onClick={() => void signOut()}>
            Sign out
          </Button>
        ) : (
          state.status === 'signed-out' && (
            <Button variant="primary" size="small" onClick={() => void signInWithGoogle()}>
              Sign in with Google
            </Button>
          )
        )
      }
    >
      {state.status === 'signed-in' ? (
        <MetaList rows={[{ label: 'Signed in as', value: state.email }]} />
      ) : (
        <Text as="p" textStyle="t4Regular" color="fg.neutralMuted">
          {state.status === 'unavailable'
            ? 'Sign-in is not set up on this build.'
            : state.status === 'unreachable'
              ? 'Could not connect. Check your connection; framing a photo works without one.'
              : left > 0
                ? `${recordCount(left)} saved only in this browser. Sign in on this device to keep them and use them on your other devices.`
                : 'Gear, films and recipes you add stay in this browser until you sign in.'}
        </Text>
      )}
      {state.status === 'signed-in' && left > 0 && (
        <>
          <Text as="p" textStyle="t4Regular" color="fg.neutralMuted">
            {recordCount(left)} in this browser {left === 1 ? 'is' : 'are'} not in your account.
          </Text>
          <div>
            <Button size="small" loading={adding} onClick={add}>
              Add to my account
            </Button>
          </div>
        </>
      )}
      {addFailed && (
        <ErrorText>Could not move your records. They are still in this browser.</ErrorText>
      )}
      {error && <ErrorText>{error}</ErrorText>}
    </Panel>
  );
};
