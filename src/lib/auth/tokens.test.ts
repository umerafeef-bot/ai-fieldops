import { describe, expect, it } from 'vitest';
import { constantTimeEquals, generateToken, hashToken } from './tokens';

/**
 * No `@vitest-environment node` docblock here, and that is the point of the split
 * from `./crypto`: nothing in this module reads configuration, so it runs anywhere.
 */

describe('generateToken', () => {
  it('produces URL-safe output with no padding', () => {
    // A token ends up in a cookie and in a password-reset URL. Anything outside this
    // alphabet would need escaping in one of those places and eventually be mangled.
    for (let index = 0; index < 50; index += 1) {
      expect(generateToken()).toMatch(/^[A-Za-z0-9_-]+$/);
    }
  });

  it('does not repeat', () => {
    const tokens = new Set(Array.from({ length: 500 }, () => generateToken()));
    expect(tokens.size).toBe(500);
  });

  it('encodes the requested number of bytes', () => {
    // 32 bytes → 43 base64url characters (ceil(32 × 4 / 3), padding stripped).
    expect(generateToken(32)).toHaveLength(43);
    expect(generateToken(16)).toHaveLength(22);
  });
});

describe('hashToken', () => {
  it('is deterministic', () => {
    const token = generateToken();
    expect(hashToken(token)).toBe(hashToken(token));
  });

  it('gives different digests for different tokens', () => {
    expect(hashToken('a')).not.toBe(hashToken('b'));
  });

  it('produces a fixed-width URL-safe digest regardless of input length', () => {
    // Fixed width matters: the storage column is `@unique`, and a variable-length
    // digest would make index behaviour depend on user input length.
    expect(hashToken('x')).toHaveLength(43);
    expect(hashToken('x'.repeat(10_000))).toHaveLength(43);
    expect(hashToken('x')).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('does not return the token it was given', () => {
    const token = generateToken();
    expect(hashToken(token)).not.toBe(token);
  });

  it('distinguishes inputs differing only in case or whitespace', () => {
    expect(hashToken('Token')).not.toBe(hashToken('token'));
    expect(hashToken('token ')).not.toBe(hashToken('token'));
  });
});

describe('constantTimeEquals', () => {
  it('accepts identical strings', () => {
    expect(constantTimeEquals('correct-code', 'correct-code')).toBe(true);
  });

  it('rejects different strings of equal length', () => {
    expect(constantTimeEquals('correct-code', 'correct-cod3')).toBe(false);
  });

  it('handles mismatched lengths without throwing', () => {
    // The reason both sides are hashed first: timingSafeEqual throws on a length
    // mismatch, and user-supplied input is exactly where lengths differ.
    expect(() => constantTimeEquals('short', 'considerably longer value')).not.toThrow();
    expect(constantTimeEquals('short', 'considerably longer value')).toBe(false);
  });

  it('treats empty strings as equal only to each other', () => {
    expect(constantTimeEquals('', '')).toBe(true);
    expect(constantTimeEquals('', 'x')).toBe(false);
  });
});
