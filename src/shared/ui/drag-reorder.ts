import type { PointerEvent as ReactPointerEvent } from 'react';

import { clampDrag, dropIndex, type RowBox } from '@/shared/lib/drop-index';

const SHIFT = 'transform 200ms cubic-bezier(0.165, 0.84, 0.44, 1)';

/**
 * Lets the rows of a list be put in order by dragging a handle. While the pointer is down the
 * row follows it exactly and the rows it passes step aside; on release the new order is handed
 * over and the list redraws in it. Moving happens through `transform` on the rows themselves, so
 * a drag does not re-render the list.
 *
 * Dragging is for pointers only. Make the handle a button that moves its row with the arrow
 * keys too, for the keyboard and for screen readers.
 * @param onMove called once on release with the row's old and new index, when they differ
 * @returns the `onPointerDown` handler for a row's handle. The handle sits inside an `li`, and
 *   every row of the list is one.
 */
export const dragToReorder =
  (onMove: (from: number, to: number) => void) => (event: ReactPointerEvent<HTMLElement>) => {
    // The row is the list item holding the handle, the list is its parent.
    const handle = event.currentTarget;
    const dragged = handle.closest('li');
    const list = dragged?.parentElement;
    if (!dragged || !list || (event.pointerType === 'mouse' && event.button !== 0)) return;
    // One drag per list: a second finger on a handle would otherwise start a drag of its own.
    if (list.querySelector('[data-dragging]')) return;
    const pointer = event.pointerId;
    const rows = [...list.children] as HTMLElement[];
    const index = rows.indexOf(dragged);
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);

    const boxes: RowBox[] = rows.map(row => {
      const { top, height } = row.getBoundingClientRect();
      return { top, height };
    });
    const step = (boxes[index]?.height ?? 0) + rowGap(list);
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const startY = event.clientY;
    // Where the list sat at the start. Scrolling mid-drag moves the rows under a still pointer,
    // so the offset is measured against the list, in the same terms as `boxes`.
    const startTop = list.getBoundingClientRect().top;
    let lastY = startY;
    let to = index;

    dragged.dataset.dragging = '';
    rows.forEach(row => {
      if (row !== dragged) row.style.transition = still ? 'none' : SHIFT;
    });

    const place = () => {
      const scrolled = list.getBoundingClientRect().top - startTop;
      const offset = clampDrag(boxes, index, lastY - startY - scrolled);
      dragged.style.transform = `translateY(${offset}px)`;
      to = dropIndex(boxes, index, offset);
      rows.forEach((row, at) => {
        if (row === dragged) return;
        const shift = at > index && at <= to ? -step : at < index && at >= to ? step : 0;
        row.style.transform = shift ? `translateY(${shift}px)` : '';
      });
    };
    const move = (moved: PointerEvent) => {
      if (moved.pointerId !== pointer) return;
      lastY = moved.clientY;
      place();
    };

    const end = (commit: boolean) => (ended: PointerEvent) => {
      if (ended.pointerId !== pointer) return;
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', cancel);
      window.removeEventListener('scroll', place, true);
      delete dragged.dataset.dragging;
      // Cleared without a transition: the list redraws in the new order in the same frame, so
      // each row is already where it was shown.
      rows.forEach(row => {
        row.style.transition = 'none';
        row.style.transform = '';
      });
      requestAnimationFrame(() => rows.forEach(row => (row.style.transition = '')));
      if (commit && to !== index) onMove(index, to);
    };
    const up = end(true);
    const cancel = end(false);

    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', cancel);
    // Capturing catches the scroll of whichever box holds the list, the page or a panel.
    window.addEventListener('scroll', place, true);
  };

const rowGap = (list: HTMLElement) => parseFloat(getComputedStyle(list).rowGap) || 0;
