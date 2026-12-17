import { FrameEditor } from '@/features/frame-photo';
import * as css from '@/shared/ui/workbench.css';
import { AppBar } from '@/widgets/app-bar';
import { TabBar } from '@/widgets/tab-bar';

/** Frame editing screen. Composes the app bar, the editor and the tab bar. */
export const EditorPage = () => (
  <div className={css.page}>
    <AppBar title="Frame" />
    <FrameEditor />
    <TabBar />
  </div>
);
