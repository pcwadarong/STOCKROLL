import { style } from '@vanilla-extract/css';

// The browser keeps vertical swipes for scrolling; sideways ones are left to the control inside.
export const guard = style({ touchAction: 'pan-y', minWidth: 0 });
