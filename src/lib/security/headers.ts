import { type NextResponse } from 'next/server';

/**
 * Security headers applied to every API response.
 *
 * These are the headers that cost nothing and defend against entire classes of
 * vulnerability: content-type sniffing, frame injection, and information leakage
 * through referrer. They are applied in one place so a route handler cannot forget
 * them, and so a single audit proves every response carries them.
 */

export function withSecureHeaders(response: NextResponse): NextResponse {
  response.headers.set('x-content-type-options', 'nosniff');
  response.headers.set('x-frame-options', 'DENY');
  response.headers.set('referrer-policy', 'strict-origin-when-cross-origin');
  response.headers.set('permissions-policy', 'camera=(), microphone=(), geolocation=()');

  if (response.headers.get('cache-control') === null) {
    response.headers.set('cache-control', 'no-store');
  }

  return response;
}

/**
 * Sets HSTS in production. The header is meaningless over HTTP and would break
 * development on plain localhost, so it is only emitted when the server is
 * configured for HTTPS.
 */
export function applyHsts(response: NextResponse, isProduction: boolean): NextResponse {
  if (!isProduction) return response;
  response.headers.set('strict-transport-security', 'max-age=63072000; includeSubDomains');
  return response;
}
