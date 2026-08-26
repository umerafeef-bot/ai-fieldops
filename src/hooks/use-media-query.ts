'use client';

import * as React from 'react';

/**
 * Subscribes to a CSS media query.
 *
 * Returns `false` during server render and the first client paint, then the real
 * value. That is deliberate rather than convenient: the server has no viewport, so
 * any other default would be a guess, and `useSyncExternalStore` guarantees the
 * correction happens before the browser paints rather than after.
 *
 * Layout must not depend on this — use Tailwind's responsive variants, which work
 * without JavaScript and without a hydration round trip. Reach for the hook only
 * for behaviour that CSS cannot express, such as where a toast is anchored.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = React.useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => {
        list.removeEventListener('change', onChange);
      };
    },
    [query],
  );

  return React.useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** Below the tablet breakpoint — the technician's phone. Mirrors tailwind.config.ts. */
export function useIsMobile(): boolean {
  return useMediaQuery('(max-width: 1023px)');
}

/** Honours the OS "reduce motion" setting for JavaScript-driven animation. */
export function usePrefersReducedMotion(): boolean {
  return useMediaQuery('(prefers-reduced-motion: reduce)');
}
