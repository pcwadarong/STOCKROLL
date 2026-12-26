import { AccountPanel } from '@/features/auth';
import { Button } from '@/shared/ui/Button';
import { LegalNote } from '@/shared/ui/LegalNote';
import { PageHeader } from '@/shared/ui/PageHeader';
import { Panel } from '@/shared/ui/Panel';
import { PageShell } from '@/widgets/page-shell';

import * as css from './MePage.css';

/**
 * The user's own screen: the account, and the legal links that the site footer carries on wide
 * screens (the footer is hidden on compact widths, where this screen is a tab).
 */
export const MePage = () => (
  <PageShell title="Me">
    <PageHeader title="Me" />
    <AccountPanel />
    <Panel
      title="Profile"
      action={
        <Button size="small" to="/profile">
          Open
        </Button>
      }
    >
      <p className={css.note}>Your recipes and their photos on one page, set up your way.</p>
    </Panel>
    <Panel title="About">
      <div className={css.legal}>
        <LegalNote />
      </div>
    </Panel>
  </PageShell>
);
