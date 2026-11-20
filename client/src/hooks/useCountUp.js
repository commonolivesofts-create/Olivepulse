import { useEffect, useState } from 'react';

const canAnimate = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  typeof window.requestAnimationFrame === 'function' &&
  !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Design only: a number that counts up from 0 to its value when it first appears (KPI cards). Gives the final
 * value at once with reduced motion and in tests (no matchMedia). Screen readers get the final value from the
 * caller (the animated number is aria-hidden there).
 * @param {number | null} target
 * @param {number} [duration] ms
 * @returns {number | null}
 */
export function useCountUp(target, duration = 1100) {
  const animate = target !== null && canAnimate();
  const [frame, setFrame] = useState({ target: null, value: 0 });

  useEffect(() => {
    if (!animate) return undefined;
    const start = performance.now();
    let id;
    const step = (now) => {
      const p = Math.min(1, (now - start) / duration);
      setFrame({ target, value: p < 1 ? target * (1 - (1 - p) ** 3) : target });
      if (p < 1) id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [animate, target, duration]);

  if (!animate) return target;
  return frame.target === target ? frame.value : 0;
}
