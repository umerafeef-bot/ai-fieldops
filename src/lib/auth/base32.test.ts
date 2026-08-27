import { describe, expect, it } from 'vitest';
import { base32Decode, base32Encode } from './base32';

/**
 * Test vectors are RFC 4648 §10, with `=` padding stripped because this encoder
 * emits unpadded output.
 */
const RFC_4648 = [
  { plain: '', encoded: '' },
  { plain: 'f', encoded: 'MY' },
  { plain: 'fo', encoded: 'MZXQ' },
  { plain: 'foo', encoded: 'MZXW6' },
  { plain: 'foob', encoded: 'MZXW6YQ' },
  { plain: 'fooba', encoded: 'MZXW6YTB' },
  { plain: 'foobar', encoded: 'MZXW6YTBOI' },
] as const;

const bytes = (text: string): Uint8Array => new Uint8Array(Buffer.from(text, 'ascii'));
const text = (data: Uint8Array): string => Buffer.from(data).toString('ascii');

describe('base32Encode', () => {
  it.each(RFC_4648)('encodes $plain to $encoded', ({ plain, encoded }) => {
    expect(base32Encode(bytes(plain))).toBe(encoded);
  });

  it('emits no padding characters', () => {
    for (const { plain } of RFC_4648) {
      expect(base32Encode(bytes(plain))).not.toContain('=');
    }
  });

  it('uses only the RFC 4648 alphabet', () => {
    // 0, 1, 8 and 9 are absent from base32 precisely because they are misread as
    // O, I, B and g when a secret is typed by hand.
    expect(base32Encode(new Uint8Array([0, 1, 255, 128, 64]))).toMatch(/^[A-Z2-7]+$/);
  });

  it('encodes a 20-byte secret to exactly 32 characters', () => {
    expect(base32Encode(new Uint8Array(20))).toHaveLength(32);
  });
});

describe('base32Decode', () => {
  it.each(RFC_4648)('decodes $encoded back to $plain', ({ plain, encoded }) => {
    const decoded = base32Decode(encoded);
    expect(decoded).not.toBeNull();
    expect(text(decoded as Uint8Array)).toBe(plain);
  });

  it('round-trips arbitrary bytes', () => {
    for (let length = 0; length < 40; length += 1) {
      const original = new Uint8Array(Array.from({ length }, (_, i) => (i * 37 + 11) % 256));
      const decoded = base32Decode(base32Encode(original));
      expect(decoded).not.toBeNull();
      expect(Array.from(decoded as Uint8Array)).toEqual(Array.from(original));
    }
  });

  it('accepts lowercase', () => {
    expect(text(base32Decode('mzxw6ytboi') as Uint8Array)).toBe('foobar');
  });

  it('accepts padding', () => {
    expect(text(base32Decode('MZXW6YTBOI======') as Uint8Array)).toBe('foobar');
  });

  it('accepts spaces and hyphens used as grouping', () => {
    // Authenticator apps and our own enrolment screen display secrets in blocks of
    // four; a user pasting that back must not be told it is invalid.
    expect(text(base32Decode('MZXW 6YTB OI') as Uint8Array)).toBe('foobar');
    expect(text(base32Decode('MZXW-6YTB-OI') as Uint8Array)).toBe('foobar');
  });

  it('rejects characters outside the alphabet', () => {
    for (const invalid of ['MZXW0', 'MZXW1', 'MZXW8', 'MZXW9', 'MZ!W6', 'МZXW6']) {
      expect(base32Decode(invalid)).toBeNull();
    }
  });

  it('returns an empty result for empty input rather than null', () => {
    // Distinct outcomes: "nothing to decode" is not "not valid base32", and the
    // caller treats them differently.
    expect(base32Decode('')).not.toBeNull();
    expect(base32Decode('')).toHaveLength(0);
    expect(base32Decode('====')).toHaveLength(0);
  });
});
