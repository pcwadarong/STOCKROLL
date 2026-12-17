import { useState } from 'react';

import {
  countGuestRecords,
  dropGuestRecords,
  readGuestRecords,
  setGuestMoveDeclined,
} from '@/shared/api/guest-store';
import { ConfirmDialog } from '@/shared/ui/ConfirmDialog';

import { recordCount } from '../model/use-guest-records';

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
 * deletes exactly the records it counted: what another tab adds meanwhile stays.
 *
 * Needs `Snackbar.RootProvider` above it.
 * @param props open state and what to do afterwards
 */
export const DiscardGuestRecords = ({ open, onClose, onDiscarded }: DiscardGuestRecordsProps) => {
  const say = useNotice();
  const [shown, setShown] = useState(() => ({ open, records: readGuestRecords() }));
  // Read again on opening only, so the number does not drop to zero while the dialog fades out.
  if (shown.open !== open) setShown({ open, records: open ? readGuestRecords() : shown.records });

  const count = recordCount(countGuestRecords(shown.records));

  const discard = () => {
    dropGuestRecords(shown.records);
    setGuestMoveDeclined(false);
    onDiscarded?.();
    say(`${count} deleted from this browser.`);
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
      There is no other copy of what was made here without an account, so this cannot be undone.
      Your account is not affected.
    </ConfirmDialog>
  );
};
