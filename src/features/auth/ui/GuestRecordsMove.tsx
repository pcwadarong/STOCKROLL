import { Snackbar, useSnackbarAdapter } from '@seed-design/react';
import { useCallback, useEffect, useRef, useState } from 'react';

import {
  countGuestRecords,
  isGuestMoveDeclined,
  setGuestMoveDeclined,
} from '@/shared/api/guest-store';
import { moveGuestRecords } from '@/shared/api/move-guest-records';
import { ConfirmDialog } from '@/shared/ui/ConfirmDialog';

import { recordCount, useGuestRecordCount } from '../model/use-guest-records';
import { useSession } from '../model/use-session';

/**
 * Moves the records made in this browser to the account after signing in. An empty account gets
 * them at once. One with records of its own is asked first: on a shared device they may be someone
 * else's. After a "no" they stay in the browser and the Me screen offers them.
 *
 * Needs `Snackbar.RootProvider` above it. Mount it once.
 */
export const GuestRecordsMove = () => {
  const { status } = useSession().state;
  const count = useGuestRecordCount();
  const adapter = useSnackbarAdapter();
  // The adapter changes whenever a snackbar opens or closes, which must not start another move.
  const snackbar = useRef(adapter);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    snackbar.current = adapter;
  }, [adapter]);

  const move = useCallback((addToExisting: boolean) => {
    const say = (message: string) =>
      snackbar.current.create({
        timeout: 6000,
        render: () => (
          <Snackbar.Root>
            <Snackbar.Content>
              <Snackbar.Message>{message}</Snackbar.Message>
            </Snackbar.Content>
            <Snackbar.HiddenCloseButton>Dismiss</Snackbar.HiddenCloseButton>
          </Snackbar.Root>
        ),
      });
    moveGuestRecords(addToExisting).then(
      result =>
        result.status === 'occupied'
          ? setAsking(true)
          : say(`${recordCount(result.count)} moved to your account.`),
      () => say('Could not move your records. They are still in this browser.'),
    );
  }, []);

  useEffect(() => {
    // A "no" was about the account that was signed in. The next one is asked afresh.
    if (status === 'signed-out') setGuestMoveDeclined(false);
    if (status === 'signed-in' && countGuestRecords() > 0 && !isGuestMoveDeclined()) move(false);
  }, [status, move]);

  return (
    <ConfirmDialog
      open={asking && status === 'signed-in'}
      onOpenChange={open => {
        setAsking(open);
        // Adding closes the dialog too, and then runs. Should it fail, the next visit asks again.
        if (!open) setGuestMoveDeclined(true);
      }}
      title={`Add ${recordCount(count)} from this browser?`}
      actions={[
        {
          label: 'Add',
          primary: true,
          onSelect: () => {
            setGuestMoveDeclined(false);
            move(true);
          },
        },
      ]}
    >
      Anything made here without an account may be someone else’s. Cancel to leave it in this
      browser; you can still add it later from the Me screen.
    </ConfirmDialog>
  );
};
