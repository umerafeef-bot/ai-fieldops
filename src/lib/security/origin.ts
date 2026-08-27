import { serverEnv } from '../env/server';
import { AppError } from '../errors';

/**
 * Cross-site request forgery defence.
 *
 * Our session lives in a cookie, so the browser attaches it to requests this
 * application did not initiate. There are two barriers against that, and both are
 * deliberate:
 *
 * 1. `SameSite=Lax` on the session cookie (see `../auth/cookies`), which stops modern
 *    browsers attaching it to a cross-site POST at all.
 * 2. This check, which verifies at the server that the request came from our own origin.
 *
 * The second is not redundant. `SameSite` is enforced by the client, so it is exactly
 * as trustworthy as the client — and "same site" is looser than "same origin": it
 * covers the whole registrable domain, so a compromised sibling subdomain is same-site
 * and would sail through. This check is the half that runs on our side of the wire.
 *
 * There is no CSRF token here, and that is a decision rather than an omission. A
 * synchroniser token is the right tool when the origin cannot be trusted — but Fetch
 * requires browsers to send `Origin` on every unsafe method, `SameSite=Lax` blocks the
 * cookie regardless, and a token adds a per-form secret to mint, store, rotate and
 * plumb through every offline mutation that gets replayed hours later from IndexedDB.
 * Origin checking gives the same guarantee against the attack that matters, with
 * nothing to keep in sync. If a future flow needs to accept requests from a foreign
 * origin, that flow should carry a bearer credential instead of a cookie, not weaken
 * this.
 */

/**
 * Methods exempt from the check.
 *
 * Safe by definition: a `GET` must not change state, so forging one achieves nothing.
 * (An endpoint that mutates on `GET` is the bug — this list is not what makes it one.)
 */
const SAFE_METHODS: ReadonlySet<string> = new Set(['GET', 'HEAD', 'OPTIONS']);

export type OriginDecision =
  /** A safe method; nothing to verify. */
  | 'not-applicable'
  | 'ok'
  /** Neither `Origin` nor a usable `Referer` arrived. */
  | 'missing'
  | 'mismatch';

function loopbackAllowed(origin: string): boolean {
  try {
    const { hostname, protocol } = new URL(origin);
    return protocol === 'http:' && (hostname === 'localhost' || hostname === '127.0.0.1');
  } catch {
    return false;
  }
}

function originOf(url: string): string | null {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

/**
 * Decides whether a request may be treated as same-origin.
 *
 * Pure, and takes the expected origin as an argument, so the whole decision table is
 * testable without an environment.
 *
 * `Referer` is consulted only when `Origin` is absent. It is the weaker signal — it
 * carries a path, it is truncated or stripped by privacy tooling, and it has a long
 * history of being unreliable — but a request with a same-origin `Referer` and no
 * `Origin` is a real shape (some corporate proxies strip `Origin`), and rejecting it
 * outright breaks those users for no gain.
 *
 * @param allowLoopback development affordance — see {@link assertSameOrigin}.
 */
export function decideOrigin(
  method: string,
  headers: { readonly origin: string | null; readonly referer: string | null },
  expectedOrigin: string,
  allowLoopback = false,
): OriginDecision {
  if (SAFE_METHODS.has(method.toUpperCase())) return 'not-applicable';

  // `null` is a literal header value, sent for sandboxed iframes and some redirects.
  // It is not our origin, so it is a mismatch — not a missing header, and certainly
  // not a pass.
  const candidate =
    headers.origin !== null && headers.origin.length > 0
      ? headers.origin
      : headers.referer !== null && headers.referer.length > 0
        ? originOf(headers.referer)
        : null;

  if (candidate === null) return 'missing';
  if (candidate === expectedOrigin) return 'ok';
  if (allowLoopback && loopbackAllowed(candidate)) return 'ok';

  return 'mismatch';
}

/**
 * Rejects any state-changing request that did not come from this application.
 *
 * Called by the route wrapper, so no individual handler has to remember it.
 *
 * **A missing `Origin` is refused.** This is the line that decides whether the check is
 * a defence or a formality: the Fetch standard requires browsers to send `Origin` on
 * every request whose method is not `GET`/`HEAD`, including same-origin ones, so on the
 * paths that matter it is always present. Treating its absence as acceptable — which is
 * a common shortcut — hands an attacker the bypass, because a stripped header is
 * precisely what they would arrange. The cost is that non-browser callers must set
 * `Origin` explicitly; `curl` needs `-H "Origin: $APP_URL"`, and that requirement is
 * documented rather than designed around.
 *
 * In development and test the check also accepts `http://localhost` and
 * `http://127.0.0.1` on any port, because `APP_URL` can only name one of them and
 * being locked out of every form for browsing to the other spelling of your own
 * machine teaches nothing. Gated on `isProduction`, so it cannot reach a deployment.
 */
export function assertSameOrigin(request: {
  readonly method: string;
  readonly headers: Headers;
}): void {
  const expectedOrigin = originOf(serverEnv.APP_URL) ?? serverEnv.APP_URL;
  const origin = request.headers.get('origin');
  const referer = request.headers.get('referer');

  const decision = decideOrigin(
    request.method,
    { origin, referer },
    expectedOrigin,
    !serverEnv.isProduction,
  );

  if (decision === 'ok' || decision === 'not-applicable') return;

  // Nothing is logged here. `defineRoute` logs exactly one line per request and spreads
  // `internalDetails` into it, so the refusal and its cause arrive together with the
  // request id — rather than as a second, orphaned line.
  //
  // The client-facing message says nothing specific. A response explaining "your Origin
  // header said X but we wanted Y" would be a tuning aid for whoever is probing.
  throw new AppError('FORBIDDEN', 403, 'This request could not be verified. Please try again.', true, {
    internalDetails: { reason: decision, origin, referer, expectedOrigin },
  });
}
