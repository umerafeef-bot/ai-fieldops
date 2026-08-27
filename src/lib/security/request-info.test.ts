// @vitest-environment node
//
// Node, not jsdom: these tests build real `Headers` objects, which jsdom does not
// reliably provide.

import { describe, expect, it } from 'vitest';
import {
  clientIpFrom,
  normalizeIpCandidate,
  rateLimitIdentity,
  requestActorInfo,
  userAgentFrom,
} from './request-info';

function headers(entries: Record<string, string>): Headers {
  return new Headers(entries);
}

describe('normalizeIpCandidate', () => {
  it('keeps a plain IPv4 address', () => {
    expect(normalizeIpCandidate('203.0.113.7')).toBe('203.0.113.7');
  });

  it('keeps a plain IPv6 address', () => {
    expect(normalizeIpCandidate('2001:db8::1')).toBe('2001:db8::1');
    expect(normalizeIpCandidate('::1')).toBe('::1');
  });

  it('trims surrounding whitespace, which every forwarded chain has', () => {
    expect(normalizeIpCandidate('  203.0.113.7 ')).toBe('203.0.113.7');
  });

  it('drops an IPv4 port', () => {
    expect(normalizeIpCandidate('203.0.113.7:54321')).toBe('203.0.113.7');
  });

  it('does not mistake IPv6 colons for a port', () => {
    // The bug this branch exists to avoid: splitting on the first colon would reduce
    // every IPv6 address to an empty string.
    expect(normalizeIpCandidate('2001:db8:85a3::8a2e:370:7334')).toBe('2001:db8:85a3::8a2e:370:7334');
  });

  it('unwraps the bracketed IPv6 form, with and without a port', () => {
    expect(normalizeIpCandidate('[2001:db8::1]:443')).toBe('2001:db8::1');
    expect(normalizeIpCandidate('[::1]')).toBe('::1');
  });

  it('drops an IPv6 zone index', () => {
    // `%eth0` names an interface on the machine that wrote it and means nothing here.
    expect(normalizeIpCandidate('fe80::1%eth0')).toBe('fe80::1');
  });

  it('lowercases so the same address produces one rate-limit bucket', () => {
    expect(normalizeIpCandidate('::FFFF:127.0.0.1')).toBe('::ffff:127.0.0.1');
    expect(normalizeIpCandidate('2001:DB8::1')).toBe('2001:db8::1');
  });

  it('rejects the literal "unknown" some proxies send', () => {
    expect(normalizeIpCandidate('unknown')).toBeNull();
  });

  it('rejects hostnames', () => {
    expect(normalizeIpCandidate('proxy.internal')).toBeNull();
  });

  it('rejects anything that is not address-shaped', () => {
    for (const value of ['', '   ', '999', 'null', '-', '1.2.3.4 5.6.7.8']) {
      expect(normalizeIpCandidate(value), JSON.stringify(value)).toBeNull();
    }
  });

  it('rejects an injection attempt rather than storing it', () => {
    // This header reaches PostgreSQL, the audit trail and a rendered device list.
    expect(normalizeIpCandidate('<script>alert(1)</script>')).toBeNull();
    expect(normalizeIpCandidate("1.2.3.4'; DROP TABLE \"Session\"; --")).toBeNull();
  });

  it('rejects a value longer than the column allows', () => {
    expect(normalizeIpCandidate('1.'.repeat(200))).toBeNull();
  });
});

describe('clientIpFrom', () => {
  it('reads a single forwarded address', () => {
    expect(clientIpFrom(headers({ 'x-forwarded-for': '203.0.113.7' }))).toBe('203.0.113.7');
  });

  it('takes the leftmost hop of a chain', () => {
    // Leftmost is the original client — and the only hop the client itself could have
    // written, which is why nothing security-critical keys on this.
    expect(
      clientIpFrom(headers({ 'x-forwarded-for': '203.0.113.7, 198.51.100.1, 192.0.2.9' })),
    ).toBe('203.0.113.7');
  });

  it('skips unusable hops instead of giving up', () => {
    expect(clientIpFrom(headers({ 'x-forwarded-for': 'unknown, 203.0.113.7' }))).toBe('203.0.113.7');
  });

  it('falls back to x-real-ip', () => {
    expect(clientIpFrom(headers({ 'x-real-ip': '198.51.100.4' }))).toBe('198.51.100.4');
  });

  it('falls back to x-real-ip when the forwarded chain is all junk', () => {
    expect(
      clientIpFrom(headers({ 'x-forwarded-for': 'unknown, garbage', 'x-real-ip': '198.51.100.4' })),
    ).toBe('198.51.100.4');
  });

  it('prefers the forwarded chain when both are present', () => {
    expect(
      clientIpFrom(headers({ 'x-forwarded-for': '203.0.113.7', 'x-real-ip': '198.51.100.4' })),
    ).toBe('203.0.113.7');
  });

  it('is null when nothing usable arrived', () => {
    expect(clientIpFrom(headers({}))).toBeNull();
    expect(clientIpFrom(headers({ 'x-forwarded-for': '' }))).toBeNull();
    expect(clientIpFrom(headers({ 'x-real-ip': 'unknown' }))).toBeNull();
  });
});

describe('userAgentFrom', () => {
  it('passes an ordinary user agent through', () => {
    const ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)';
    expect(userAgentFrom(headers({ 'user-agent': ua }))).toBe(ua);
  });

  it('is null when absent', () => {
    expect(userAgentFrom(headers({}))).toBeNull();
  });

  it('truncates rather than letting a header size the column', () => {
    const result = userAgentFrom(headers({ 'user-agent': 'x'.repeat(10_000) }));

    expect(result).not.toBeNull();
    expect(result?.length).toBeLessThanOrEqual(512);
  });
});

describe('requestActorInfo', () => {
  it('collects both fields', () => {
    const request = {
      headers: headers({ 'x-forwarded-for': '203.0.113.7', 'user-agent': 'FieldOps/1.0' }),
    };

    expect(requestActorInfo(request)).toEqual({
      ipAddress: '203.0.113.7',
      userAgent: 'FieldOps/1.0',
    });
  });

  it('reports nulls rather than inventing values', () => {
    expect(requestActorInfo({ headers: headers({}) })).toEqual({
      ipAddress: null,
      userAgent: null,
    });
  });
});

describe('rateLimitIdentity', () => {
  it('is the address when there is one', () => {
    expect(rateLimitIdentity({ headers: headers({ 'x-real-ip': '203.0.113.7' }) })).toBe(
      '203.0.113.7',
    );
  });

  it('shares one bucket when the address is unknown, rather than skipping the limiter', () => {
    // The alternative — no identifier, no limit — would make the limiter optional for
    // anyone who could strip a header.
    expect(rateLimitIdentity({ headers: headers({}) })).toBe('unknown-address');
  });
});
