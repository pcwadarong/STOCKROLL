import { useCallback, useEffect, useState } from 'react';

import {
  countGuestRecords,
  isGuestMoveDeclined,
  setGuestMoveDeclined,
} from '@/shared/api/guest-store';
import { moveGuestRecords } from '@/shared/api/move-guest-records';
import { ConfirmDialog } from '@/shared/ui/ConfirmDialog';

import { recordCount, useGuestRecordCount } from '../model/use-guest-records';
import { useSession } from '../model/use-session';

import { DiscardGuestRecords } from './DiscardGuestRecords';
import { useNotice } from './use-notice';

/**
 * Moves the records made in this browser to the account after signing in. An empty account gets
 * them at once. One with records of its own is asked first: on a shared device they may be someone
 * else's. The answer can also be to delete them, or "Not now", which leaves them in the browser for
 * the Me screen to offer.
 *
 * Needs `Snackbar.RootProvider` above it. Mount it once.
 */
export const GuestRecordsMove = () => {
  const { status } = useSession().state;
  const count = useGuestRecordCount();
  const say = useNotice();
  const [asking, setAsking] = useState<'add' | 'discard' | null>(null);

  const move = useCallback(
    (addToExisting: boolean) => {
      moveGuestRecords(addToExisting).then(
        result =>
          result.status === 'occupied'
            ? setAsking('add')
            : say(`${recordCount(result.count)} moved to your account.`),
        () => say('Could not move your records. They are still in this browser.'),
      );
    },
    [say],
  );

  useEffect(() => {
    // A "no" was about the account that was signed in. The next one is asked afresh.
    if (status === 'signed-out') setGuestMoveDeclined(false);
    if (status === 'signed-in' && countGuestRecords() > 0 && !isGuestMoveDeclined()) move(false);
  }, [status, move]);

  return (
    <>
      <ConfirmDialog
        // Another tab may have moved or deleted the records while the question was open.
        open={asking === 'add' && status === 'signed-in' && count > 0}
        onOpenChange={open => {
          setAsking(open ? 'add' : null);
          // Every answer closes the dialog first. The other two then take this "no" back, so if
          // they are not carried through, the next visit asks again.
          if (!open) setGuestMoveDeclined(true);
        }}
        title={`Add ${recordCount(count)} from this browser?`}
        cancelLabel="Not now"
        actions={[
          {
            label: 'Discard',
            onSelect: () => {
              setGuestMoveDeclined(false);
              setAsking('discard');
            },
          },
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
        Anything made here without an account may be someone else’s. “Not now” leaves it in this
        browser; you can still add it later from the Me screen.
      </ConfirmDialog>
      <DiscardGuestRecords
        open={asking === 'discard' && status === 'signed-in'}
        onClose={() => setAsking('add')}
        onDiscarded={() => setAsking(null)}
      />
    </>
  );
};
