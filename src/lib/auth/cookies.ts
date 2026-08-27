import { cookies } from 'next/headers';
import { serverEnv } from '../env/server';

/**
 * The session cookie.
 *
 * A thin adapter over `next/headers` kept separate from `./session` so the store
 * stays a pure database module — testable, and callable from places that have no
 * request context at all, like the scheduled cleanup job.
 *
 * Reading works anywhere in a request. Writing only works inside a Route Handler or
 * a Server Action; Next throws if a Server Component tries, and that restriction is
 * correct — a page render that mutates authentication state is a page render that
 * cannot be safely cached or retried.
 */

/**
 * `__Host-` in production only.
 *
 * The prefix is a real defence: browsers refuse a `__Host-` cookie unless it is
 * `Secure`, `Path=/` and carries no `Domain`, which stops a compromised subdomain
 * from overwriting our session cookie. It also requires HTTPS, so development over
 * plain http would silently drop every cookie and present as "sign-in does nothing".
 * The name differs between environments as a consequence — worth knowing when
 * inspecting cookies in devtools.
 */
export const SESSION_COOKIE_NAME = serverEnv.isProduction
  ? '__Host-fieldops-session'
  : 'fieldops-session';

/**
 * Attributes, in one place.
 *
 * `httpOnly` — script cannot read the token, so an XSS bug cannot exfiltrate a
 * session. This is the single most valuable attribute here and the reason the token
 * never touches `localStorage`, despite the offline-first design.
 *
 * `sameSite: 'lax'` — the browser withholds the cookie on cross-site POSTs, which is
 * where CSRF lives, while still sending it on top-level navigation. `'strict'` would
 * break every inbound link that matters: the email verification link, the password
 * reset link, and the notification deep-link into a job all arrive as cross-site
 * navigations, and under `'strict'` each would land on a sign-in page. Lax plus the
 * origin check in the API layer is the combination that holds.
 *
 * `secure` in production only, for the same http-localhost reason as the name.
 */
function baseOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: serverEnv.isProduction,
    path: '/',
  } as const;
}

/** The token as presented by the browser, or null. */
export function readSessionCookie(): string | null {
  return cookies().get(SESSION_COOKIE_NAME)?.value ?? null;
}

/**
 * Writes the session cookie. Route Handlers and Server Actions only.
 *
 * `maxAgeSeconds` comes from the issued session so the browser drops the cookie at
 * the same instant the database row stops validating.
 */
export function setSessionCookie(token: string, maxAgeSeconds: number): void {
  cookies().set(SESSION_COOKIE_NAME, token, { ...baseOptions(), maxAge: maxAgeSeconds });
}

/**
 * Removes the session cookie.
 *
 * Overwritten with an empty value at `Max-Age=0` rather than deleted by name. A
 * plain delete only matches on name and path; setting the same attributes we wrote
 * guarantees the browser clears the cookie we actually set rather than leaving a
 * shadow copy that keeps arriving on every request.
 */
export function clearSessionCookie(): void {
  cookies().set(SESSION_COOKIE_NAME, '', { ...baseOptions(), maxAge: 0 });
}
