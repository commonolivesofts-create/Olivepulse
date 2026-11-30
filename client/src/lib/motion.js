/**
 * "Pause animations" (Stage 18E): the aurora, the hero shine, the live dots and the rotating borders move all the
 * time, so anyone can stop them (WCAG 2.2.2) from the command palette. The choice is the `data-motion` attribute on
 * <html> ('off' = paused), remembered in this browser only; public/theme-init.js applies it before the page is drawn.
 * The system "reduce motion" setting stops them as well (CSS), whatever this says.
 */
export const MOTION_KEY = 'op_motion';

/** @returns {boolean} true when animations are paused in this browser */
export const motionPaused = () => document.documentElement.dataset.motion === 'off';

/** Pause or resume, and remember it. */
export function setMotionPaused(paused) {
  const root = document.documentElement;
  if (paused) root.dataset.motion = 'off';
  else delete root.dataset.motion;
  try {
    if (paused) window.localStorage.setItem(MOTION_KEY, 'off');
    else window.localStorage.removeItem(MOTION_KEY);
  } catch {
    // Not remembered in this browser; applies to this visit.
  }
}
