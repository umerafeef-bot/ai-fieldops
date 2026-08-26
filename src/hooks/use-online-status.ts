'use client';

import * as React from 'react';

/**
 * Whether the browser believes it has a network connection.
 *
 * `navigator.onLine` is a weak signal and is treated as such: it reports true on a
 * captive-portal hotel wifi that drops every request, and it cannot know that our
 * own API is down. It is therefore used only to *predict* connectivity for the
 * indicator; the sync engine (Day 5) decides the real answer from whether requests
 * actually succeed, and feeds that back through SyncStatusProvider.
 *
 * Defaults to online during server render, because assuming offline would flash a
 * warning at every visitor on first paint.
 */
export function useOnlineStatus(): boolean {
  const subscribe = React.useCallback((onChange: () => void) => {
    window.addEventListener('online', onChange);
    window.addEventListener('offline', onChange);
    return () => {
      window.removeEventListener('online', onChange);
      window.removeEventListener('offline', onChange);
    };
  }, []);

  return React.useSyncExternalStore(
    subscribe,
    () => window.navigator.onLine,
    () => true,
  );
}
