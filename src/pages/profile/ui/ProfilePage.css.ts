import { vars } from '@seed-design/css/vars';
import { style } from '@vanilla-extract/css';

import { labelText } from '@/shared/ui/label.css';

export const page = style({ display: 'flex', flexDirection: 'column', minHeight: '100dvh' });

// The owner's bar above the profile: who can see it and the way into editing.
export const bar = style({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: vars.$dimension.x3,
  paddingBlock: vars.$dimension.x3,
  paddingInline: `max(${vars.$dimension.x4}, env(safe-area-inset-left))`,
  borderBottom: `1px solid ${vars.$color.stroke.neutralWeak}`,
  background: vars.$color.bg.layerDefault,
});

export const note = style([labelText, { margin: 0, color: vars.$color.fg.neutralSubtle }]);

// Keeps the notice in line with the bar above it. Takes no room when there is no notice.
export const notice = style({
  paddingInline: `max(${vars.$dimension.x4}, env(safe-area-inset-left))`,
  // The notice has a rule of its own on top, which would double the bar's if they touched.
  selectors: { '&:not(:empty)': { paddingBlock: vars.$dimension.x4 } },
});

export const main = style({
  flex: 1,
  display: 'flex',
  flexDirection: 'column',
  paddingBottom: 'env(safe-area-inset-bottom)',
});
