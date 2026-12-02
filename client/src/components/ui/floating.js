import { useLayoutEffect, useState } from 'react';

/**
 * Floating lists and menus (Stage 19 fix): an open dropdown is drawn in a portal on top of the page instead of inside
 * its card, so a neighbouring card, a scrolling table or a clipped banner can never cover or cut it. It is placed
 * under its button (or above it when there is no room below), follows scrolling and resizing, and is never wider
 * than the window.
 *
 * Inside a modal <dialog> the portal goes into the dialog itself: the dialog sits in the browser's top layer, and
 * anything outside it would be drawn behind it.
 */

const MARGIN = 8; // keep this far from the window edges

/** Where to put the portal for a dropdown opened from `anchor`. */
export const portalTarget = (anchor) => anchor?.closest('dialog[open]') ?? document.body;

/**
 * Fixed-position style for a floating panel under (or above) `anchorRef`.
 * @param {{ current: HTMLElement | null }} anchorRef
 * @param {boolean} open
 * @param {{ align?: 'stretch'|'left'|'right', gap?: number, maxHeight?: number, minWidth?: number }} [options]
 *   stretch = as wide as the button (at least `minWidth`); left / right = its own width, lined up with that edge
 * @returns {{ style: object | null, placement: 'below' | 'above', target: Element | null }}  `target` = where to
 *   render the portal (the open dialog holding the button, or the page)
 */
export function useFloating(anchorRef, open, { align = 'stretch', gap = 6, maxHeight = 288, minWidth = 0 } = {}) {
  const [state, setState] = useState({ style: null, placement: 'below', target: null });

  useLayoutEffect(() => {
    if (!open) return undefined;
    let frame = 0;
    const place = () => {
      const anchor = anchorRef.current;
      if (!anchor) return;
      const box = anchor.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const below = vh - box.bottom - gap - MARGIN;
      const above = box.top - gap - MARGIN;
      const placement = below < Math.min(maxHeight, 220) && above > below ? 'above' : 'below';
      const room = Math.max(120, placement === 'below' ? below : above);
      const style = {
        position: 'fixed',
        zIndex: 70,
        maxHeight: Math.min(maxHeight, room),
        maxWidth: vw - 2 * MARGIN,
      };
      if (placement === 'below') style.top = box.bottom + gap;
      else style.bottom = vh - box.top + gap;
      if (align === 'right') {
        style.right = Math.max(MARGIN, vw - box.right);
      } else {
        style.left = Math.min(Math.max(MARGIN, box.left), vw - MARGIN - Math.max(box.width, minWidth));
        if (align === 'stretch') style.width = Math.max(box.width, minWidth);
      }
      setState({ style, placement, target: portalTarget(anchor) });
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(place);
    };
    place();
    window.addEventListener('scroll', schedule, true);
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
    };
  }, [anchorRef, open, align, gap, maxHeight, minWidth]);

  return open ? state : { style: null, placement: 'below', target: null };
}
