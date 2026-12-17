import type { ReactNode } from 'react';

import { EmptyState } from '@/shared/ui/EmptyState';
import { Panel } from '@/shared/ui/Panel';

import { useSession } from '../model/use-session';

/**
 * Shows its children once it is known where the visitor's records are: in their account, or in
 * this browser without one. Until then an empty list would look like lost records.
 * @param props `what` names the records for the notice's copy; children are the screen's content
 */
export const RecordsGate = ({ what, children }: { what: string; children: ReactNode }) => {
  const { state } = useSession();

  if (state.status === 'loading') return null;
  if (state.status !== 'unreachable') return children;

  const subject = `${what[0]?.toUpperCase()}${what.slice(1)}`;
  return (
    <Panel>
      <EmptyState title="Could not connect">
        {subject} are kept online. Check your connection; framing a photo works without one.
      </EmptyState>
    </Panel>
  );
};
