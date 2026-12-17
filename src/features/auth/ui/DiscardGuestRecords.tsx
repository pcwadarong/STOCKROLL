import { useState } from 'react';

import {
  countGuestRecords,
  discardGuestRecords,
  readGuestRecords,
  setGuestMoveDeclined,
} from '@/shared/api/guest-store';
import { ConfirmDialog } from '@/shared/ui/ConfirmDialog';

import { recordCount } from '../model/use-guest-records';
import { useSession } from '../model/use-session';

import { useNotice } from './use-notice';

type DiscardGuestRecordsProps = {
  open: boolean;
  /** Called when the dialog closes, whatever the answer was. */
  onClose: () => void;
  /** Called after `onClose` once the records are gone. */
  onDiscarded?: () => void;
};

/**
 * Asks once more before deleting the records kept in this browser, the only copy there is. It
 * deletes only the records it counted: what another tab adds or changes meanwhile stays.
 *
 * Needs `Snackbar.RootProvider` above it.
 * @param props open state and what to do afterwards
 */
export const DiscardGuestRecords = ({ open, onClose, onDiscarded }: DiscardGuestRecordsProps) => {
  const { status } = useSession().state;
  const say = useNotice();
  const [shown, setShown] = useState(() => ({ open, records: readGuestRecords() }));
  // Read again on opening only, so the number does not drop to zero while the dialog fades out.
  if (shown.open !== open) setShown({ open, records: open ? readGuestRecords() : shown.records });

  const count = recordCount(countGuestRecords(shown.records));

  const discard = () => {
    const deleted = discardGuestRecords(shown.records);
    setGuestMoveDeclined(false);
    onDiscarded?.();
    say(`${recordCount(deleted)} deleted from this browser.`);
  };

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={next => {
        if (!next) onClose();
      }}
      title={`Delete ${count} from this browser?`}
      actions={[{ label: 'Delete', primary: true, onSelect: discard }]}
    >
      {status === 'signed-in'
        ? 'There is no other copy of what was made here without an account, so this cannot be undone. Your account is not affected.'
        : // Signing in does bring records along, which makes it easy to expect deleted ones back.
          'Signing in later will not bring back what you delete here. To keep your records, sign in first and they will move to your account.'}
    </ConfirmDialog>
  );
};
