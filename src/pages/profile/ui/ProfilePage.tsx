import { GuestNotice, RecordsGate } from '@/features/auth';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Panel } from '@/shared/ui/Panel';
import { AppBar } from '@/widgets/app-bar';

import { useProfileRecipes } from '../model/use-profile-recipes';
import { NAME_PLACEHOLDER, useProfileStyle } from '../model/use-profile-style';

import { ProfileView } from './ProfileView';

import * as css from './ProfilePage.css';

/**
 * The user's profile page: recipes and their example photos, laid out the way the user set it
 * up. Only its owner can open it for now, so a bar on top says so and leads to editing.
 */
export const ProfilePage = () => {
  const { style } = useProfileStyle();
  const { recipes, ready, failed } = useProfileRecipes(style.order);

  return (
    <div className={css.page}>
      <AppBar back="/me" title="Profile" />
      <main className={css.main}>
        <div className={css.bar}>
          <p className={css.note}>Only you can see this page for now.</p>
          <Button size="small" to="/profile/edit">
            Edit profile
          </Button>
        </div>
        <RecordsGate what="recipes">
          <div className={css.notice}>
            <GuestNotice />
          </div>
          {ready ? (
            <ProfileView style={style} recipes={recipes} fallbackName={NAME_PLACEHOLDER} />
          ) : (
            <Panel>
              <EmptyState title={failed ? 'Could not load your recipes' : 'Loading'}>
                {failed ? 'Reload the page to try again.' : 'One moment.'}
              </EmptyState>
            </Panel>
          )}
        </RecordsGate>
      </main>
    </div>
  );
};
