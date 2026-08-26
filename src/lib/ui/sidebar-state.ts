/**
 * The sidebar collapse cookie contract.
 *
 * Two different runtimes touch this cookie: the client writes it when the user
 * collapses the rail, and the server reads it while rendering so the very first
 * paint is already the right width. If the name or the value strings drifted between
 * them the symptom would be a rail that silently forgets its state — so both sides
 * import from here, and this module is deliberately free of React and of
 * `'use client'` so either runtime can.
 *
 * Cookie rather than `localStorage`: `localStorage` is unreadable during server
 * rendering, which means a flash of the wrong layout on every full page load.
 */
export const SIDEBAR_COOKIE = 'fieldops.sidebar';

export const SIDEBAR_COLLAPSED = 'collapsed';
export const SIDEBAR_EXPANDED = 'expanded';

const MAX_AGE_SECONDS = 365 * 24 * 60 * 60;

/** The exact `document.cookie` string the client writes. */
export function sidebarCookieValue(collapsed: boolean): string {
  const state = collapsed ? SIDEBAR_COLLAPSED : SIDEBAR_EXPANDED;
  // No `secure` flag: this is a layout preference, it carries no authority, and
  // omitting it keeps the rail's memory working over plain http in development.
  return `${SIDEBAR_COOKIE}=${state};path=/;max-age=${MAX_AGE_SECONDS};samesite=lax`;
}

/** Anything other than an explicit `collapsed` means expanded — including absent. */
export function parseSidebarCookie(value: string | undefined): boolean {
  return value === SIDEBAR_COLLAPSED;
}
