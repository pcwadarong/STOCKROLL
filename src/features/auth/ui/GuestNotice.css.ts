import { vars } from '@seed-design/css/vars';
import { style } from '@vanilla-extract/css';

export const root = style({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: vars.$dimension.x4,
  paddingBlock: vars.$dimension.x4,
  borderBlock: `1px solid ${vars.$color.stroke.neutralSubtle}`,
});

// Takes the line until it would be too narrow to read; then the button moves below it.
export const text = style({ flex: '1 1 16rem', margin: 0, color: vars.$color.fg.neutralMuted });
