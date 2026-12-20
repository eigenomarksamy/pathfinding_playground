import { useSyncExternalStore } from 'react';

const darkScheme = '(prefers-color-scheme: dark)';

/** whether the dark scheme is on, following a change of it. */
export function useDarkScheme(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(darkScheme);
      query.addEventListener('change', onChange);
      return () => query.removeEventListener('change', onChange);
    },
    () => window.matchMedia(darkScheme).matches,
  );
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
