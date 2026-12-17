import { type PointerEvent, type ReactNode, useEffect, useRef } from 'react';

import { touchIntent } from '../lib/touch-intent';

import * as css from './TouchGuard.css';

/** Marks an element inside a `TouchGuard` that a finger may drag in any direction at once. */
export const DRAG_HANDLE = { 'data-drag-handle': '' } as const;

/** A touch this soon after the page last scrolled is there to stop it, not to pick a value. */
const SCROLL_SETTLE_MS = 100;

type Press = {
  id: number;
  x: number;
  y: number;
  /** `held`: not decided yet. `live`: the control has it. `dropped`: it was a scroll. */
  state: 'held' | 'live' | 'dropped';
  stopsScroll: boolean;
};

const replay = (type: 'pointerdown' | 'pointerup', event: PointerEvent) =>
  event.target.dispatchEvent(
    new window.PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      composed: true,
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      isPrimary: event.isPrimary,
      clientX: event.clientX,
      clientY: event.clientY,
    }),
  );

/**
 * Keeps a control that reacts to the first touch (a slider, a grid) from changing when the finger
 * only meant to scroll past it. A press reaches the control once it turns out to be a tap or a
 * sideways drag; a vertical one scrolls the page. The mouse is not held back.
 * @param props the control to guard
 */
export const TouchGuard = ({ children }: { children: ReactNode }) => {
  const root = useRef<HTMLDivElement>(null);
  const press = useRef<Press>(undefined);
  const replaying = useRef(false);
  const scrolledAt = useRef(-Infinity);

  useEffect(() => {
    const element = root.current;
    const scrolled = () => {
      scrolledAt.current = performance.now();
    };
    // Once the control has the finger, the page must not start scrolling when the drag turns
    // vertical. React listens to touchmove passively, where this has no effect.
    const keepStill = (event: TouchEvent) => {
      if (press.current?.state === 'live' && event.cancelable) event.preventDefault();
    };
    document.addEventListener('scroll', scrolled, { capture: true, passive: true });
    element?.addEventListener('touchmove', keepStill, { passive: false });
    return () => {
      document.removeEventListener('scroll', scrolled, { capture: true });
      element?.removeEventListener('touchmove', keepStill);
    };
  }, []);

  const send = (type: 'pointerdown' | 'pointerup', event: PointerEvent) => {
    replaying.current = true;
    replay(type, event);
    replaying.current = false;
  };

  const down = (event: PointerEvent) => {
    if (replaying.current) return;
    if (event.pointerType === 'mouse') {
      press.current = undefined;
      return;
    }
    if (!event.isPrimary) {
      event.stopPropagation();
      return;
    }
    const onHandle = Boolean((event.target as Element).closest('[data-drag-handle]'));
    press.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      state: onHandle ? 'live' : 'held',
      stopsScroll: performance.now() - scrolledAt.current < SCROLL_SETTLE_MS,
    };
    if (onHandle) return;
    event.stopPropagation();
    // No emulated mouse events after the tap; this does not block scrolling.
    event.preventDefault();
  };

  const move = (event: PointerEvent) => {
    const current = press.current;
    if (event.pointerType === 'mouse' || !current) return;
    if (event.pointerId !== current.id) {
      event.stopPropagation();
      return;
    }
    if (current.state === 'held') {
      const intent = touchIntent(event.clientX - current.x, event.clientY - current.y);
      if (intent === 'scroll') current.state = 'dropped';
      if (intent === 'drag') {
        current.state = 'live';
        // Where the finger is now, not where it landed: the move that follows in this same event
        // must not see a different value from the press.
        send('pointerdown', event);
      }
    }
    if (current.state !== 'live') event.stopPropagation();
  };

  const up = (event: PointerEvent) => {
    const current = press.current;
    if (replaying.current || event.pointerType === 'mouse' || !current) return;
    if (event.pointerId !== current.id) {
      event.stopPropagation();
      return;
    }
    press.current = undefined;
    if (current.state === 'live') return;
    if (current.state === 'held' && !current.stopsScroll) send('pointerdown', event);
    else event.stopPropagation();
  };

  const cancel = (event: PointerEvent) => {
    const current = press.current;
    if (event.pointerId !== current?.id) return;
    press.current = undefined;
    // SEED's slider ends a drag only on pointerup, so a cancelled one would stay grabbed.
    if (current.state === 'live') send('pointerup', event);
  };

  return (
    <div
      ref={root}
      className={css.guard}
      onPointerDownCapture={down}
      onPointerMoveCapture={move}
      onPointerUpCapture={up}
      onPointerCancelCapture={cancel}
    >
      {children}
    </div>
  );
};
