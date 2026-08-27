// @vitest-environment node
//
// Node, not jsdom: `assertSameOrigin` reads `env/server`.

import { describe, expect, it } from 'vitest';
import { assertSameOrigin, decideOrigin } from './origin';

const APP = 'https://fieldops.example.com';

function headers(values: { origin?: string | null; referer?: string | null } = {}): {
  origin: string | null;
  referer: string | null;
} {
  return { origin: values.origin ?? null, referer: values.referer ?? null };
}

describe('decideOrigin', () => {
  it('skips methods that cannot change state', () => {
    for (const method of ['GET', 'HEAD', 'OPTIONS', 'get', 'head']) {
      expect(decideOrigin(method, headers(), APP), method).toBe('not-applicable');
    }
  });

  it('checks every method that can', () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'post', 'delete']) {
      expect(decideOrigin(method, headers({ origin: APP }), APP), method).toBe('ok');
      expect(decideOrigin(method, headers(), APP), method).toBe('missing');
    }
  });

  it('accepts our own origin', () => {
    expect(decideOrigin('POST', headers({ origin: APP }), APP)).toBe('ok');
  });

  it('refuses a request with no origin and no referer', () => {
    // The decision that makes this a defence rather than decoration: browsers always
    // send Origin on unsafe methods, so its absence is not a browser being cautious.
    expect(decideOrigin('POST', headers(), APP)).toBe('missing');
  });

  it('treats an empty origin as absent', () => {
    expect(decideOrigin('POST', headers({ origin: '' }), APP)).toBe('missing');
  });

  it('refuses another site', () => {
    expect(decideOrigin('POST', headers({ origin: 'https://evil.example.com' }), APP)).toBe(
      'mismatch',
    );
  });

  it('refuses a sibling subdomain', () => {
    // Same *site*, different *origin*. SameSite=Lax would let this cookie through; this
    // is the half of the defence that does not.
    expect(decideOrigin('POST', headers({ origin: 'https://blog.example.com' }), APP)).toBe(
      'mismatch',
    );
  });

  it('refuses our own host on the wrong scheme or port', () => {
    expect(decideOrigin('POST', headers({ origin: 'http://fieldops.example.com' }), APP)).toBe(
      'mismatch',
    );
    expect(decideOrigin('POST', headers({ origin: 'https://fieldops.example.com:8443' }), APP)).toBe(
      'mismatch',
    );
  });

  it('refuses the literal "null" origin', () => {
    // Sent by sandboxed iframes and some cross-origin redirects. It is a value, not a
    // missing header, and it is not us.
    expect(decideOrigin('POST', headers({ origin: 'null' }), APP)).toBe('mismatch');
  });

  it('refuses a prefix of our origin', () => {
    expect(decideOrigin('POST', headers({ origin: 'https://fieldops.example.com.evil.net' }), APP)).toBe(
      'mismatch',
    );
  });

  describe('referer fallback', () => {
    it('accepts a same-origin referer when origin is absent', () => {
      expect(decideOrigin('POST', headers({ referer: `${APP}/jobs/new` }), APP)).toBe('ok');
    });

    it('compares only the origin part of the referer', () => {
      expect(
        decideOrigin('POST', headers({ referer: `${APP}/jobs?id=1#section` }), APP),
      ).toBe('ok');
    });

    it('refuses a foreign referer', () => {
      expect(decideOrigin('POST', headers({ referer: 'https://evil.example.com/x' }), APP)).toBe(
        'mismatch',
      );
    });

    it('treats an unparseable referer as absent', () => {
      expect(decideOrigin('POST', headers({ referer: 'not a url' }), APP)).toBe('missing');
    });

    it('is ignored when origin is present', () => {
      // Origin is the stronger signal; a matching referer must not rescue a foreign one.
      expect(
        decideOrigin('POST', headers({ origin: 'https://evil.example.com', referer: `${APP}/x` }), APP),
      ).toBe('mismatch');
    });
  });

  describe('loopback allowance', () => {
    it('is off unless asked for', () => {
      expect(decideOrigin('POST', headers({ origin: 'http://localhost:3000' }), APP)).toBe(
        'mismatch',
      );
    });

    it('accepts either spelling of the local machine on any port when enabled', () => {
      for (const origin of ['http://localhost:3000', 'http://localhost:4000', 'http://127.0.0.1:3000']) {
        expect(decideOrigin('POST', headers({ origin }), APP, true), origin).toBe('ok');
      }
    });

    it('does not extend to other hosts', () => {
      expect(decideOrigin('POST', headers({ origin: 'https://evil.example.com' }), APP, true)).toBe(
        'mismatch',
      );
      // Not loopback, however much it looks like it.
      expect(decideOrigin('POST', headers({ origin: 'http://localhost.evil.net' }), APP, true)).toBe(
        'mismatch',
      );
    });

    it('does not accept https loopback, which is not what next dev serves', () => {
      expect(decideOrigin('POST', headers({ origin: 'https://localhost:3000' }), APP, true)).toBe(
        'mismatch',
      );
    });
  });
});

describe('assertSameOrigin', () => {
  function request(method: string, headerEntries: Record<string, string> = {}) {
    return { method, headers: new Headers(headerEntries) };
  }

  /** Captured rather than asserted through `toThrow`, which does not take matchers. */
  function refusalFrom(method: string, headerEntries: Record<string, string> = {}): {
    readonly code?: string;
    readonly httpStatus?: number;
    readonly message: string;
    readonly internalDetails?: Record<string, unknown>;
  } {
    try {
      assertSameOrigin(request(method, headerEntries));
    } catch (error) {
      return error as { message: string };
    }
    throw new Error('expected assertSameOrigin to refuse the request');
  }

  it('passes a safe method with no headers at all', () => {
    expect(() => assertSameOrigin(request('GET'))).not.toThrow();
  });

  it('passes a request from the configured origin', () => {
    // APP_URL is http://localhost:3000 under vitest.setup.ts.
    expect(() => assertSameOrigin(request('POST', { origin: 'http://localhost:3000' }))).not.toThrow();
  });

  it('throws a 403 for a foreign origin', () => {
    const refusal = refusalFrom('POST', { origin: 'https://evil.example.com' });

    expect(refusal.code).toBe('FORBIDDEN');
    expect(refusal.httpStatus).toBe(403);
  });

  it('throws when the origin header is missing', () => {
    expect(refusalFrom('POST').code).toBe('FORBIDDEN');
  });

  it('keeps the offending origin out of the client-facing message', () => {
    const refusal = refusalFrom('POST', { origin: 'https://evil.example.com' });

    expect(refusal.message).not.toContain('evil.example.com');
    expect(refusal.message).not.toContain('localhost');
    // Operators still get it, via the channel that is never serialised.
    expect(refusal.internalDetails).toMatchObject({
      reason: 'mismatch',
      origin: 'https://evil.example.com',
    });
  });
});
