import { describe, expect, it } from 'vitest';
import { base32Encode } from './base32';
import {
  TOTP_PERIOD_SECONDS,
  generateTotpSecret,
  hotpCode,
  totpAuthUri,
  totpCode,
  totpStepAt,
  verifyTotpCode,
} from './totp';

/**
 * The important tests here are the RFC 6238 vectors. They are the difference
 * between "our TOTP works against our own implementation" — which proves nothing —
 * and "our TOTP agrees with the standard every authenticator app implements".
 *
 * RFC 6238 Appendix B uses the ASCII seed "12345678901234567890" and 8-digit codes.
 */
const RFC_SEED_ASCII = '12345678901234567890';
const RFC_SECRET = base32Encode(new Uint8Array(Buffer.from(RFC_SEED_ASCII, 'ascii')));

/** From RFC 6238 Appendix B, the SHA-1 rows. */
const RFC_6238_SHA1 = [
  { atSeconds: 59, expected: '94287082' },
  { atSeconds: 1111111109, expected: '07081804' },
  { atSeconds: 1111111111, expected: '14050471' },
  { atSeconds: 1234567890, expected: '89005924' },
  { atSeconds: 2000000000, expected: '69279037' },
  { atSeconds: 20000000000, expected: '65353130' },
] as const;

/** From RFC 4226 Appendix D, counter 0–9 with the same seed, 6 digits. */
const RFC_4226_HOTP = [
  '755224',
  '287082',
  '359152',
  '969429',
  '338314',
  '254676',
  '287922',
  '162583',
  '399871',
  '520489',
] as const;

describe('RFC vectors', () => {
  it('encodes the RFC seed to the documented base32 secret', () => {
    // Guards the whole vector suite: if this drifts, every code below would be
    // computed from the wrong key and the failures would be baffling.
    expect(RFC_SECRET).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  });

  it.each(RFC_4226_HOTP.map((expected, counter) => ({ counter, expected })))(
    'matches RFC 4226 HOTP at counter $counter',
    ({ counter, expected }) => {
      expect(hotpCode(RFC_SECRET, counter, 6)).toBe(expected);
    },
  );

  it.each(RFC_6238_SHA1)('matches RFC 6238 TOTP at t=$atSeconds', ({ atSeconds, expected }) => {
    expect(totpCode(RFC_SECRET, { atSeconds, digits: 8 })).toBe(expected);
  });
});

describe('totpStepAt', () => {
  it('divides unix time into 30-second steps', () => {
    expect(totpStepAt(0)).toBe(0);
    expect(totpStepAt(29)).toBe(0);
    expect(totpStepAt(30)).toBe(1);
    expect(totpStepAt(59)).toBe(1);
    expect(totpStepAt(1111111109)).toBe(37037036);
  });
});

describe('generateTotpSecret', () => {
  it('produces a 32-character base32 secret', () => {
    expect(generateTotpSecret()).toMatch(/^[A-Z2-7]{32}$/);
  });

  it('does not repeat', () => {
    const secrets = new Set(Array.from({ length: 200 }, () => generateTotpSecret()));
    expect(secrets.size).toBe(200);
  });
});

describe('hotpCode', () => {
  it('returns null for an undecodable secret', () => {
    // A corrupt or wrongly-decrypted secret must read as "no valid code", never
    // throw inside a login route.
    expect(hotpCode('not base32 at all!', 0)).toBeNull();
    expect(hotpCode('', 0)).toBeNull();
  });

  it('pads short codes to the full width', () => {
    // Codes are compared as strings. A numerically small code that lost its leading
    // zeros would never match what the user's app displays.
    const codes = Array.from({ length: 200 }, (_, counter) => hotpCode(RFC_SECRET, counter));
    for (const code of codes) {
      expect(code).toMatch(/^\d{6}$/);
    }
  });
});

describe('verifyTotpCode', () => {
  const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  const now = 1_700_000_000;
  const codeAt = (atSeconds: number): string => totpCode(secret, { atSeconds }) as string;

  it('accepts the current code', () => {
    const result = verifyTotpCode(secret, codeAt(now), { atSeconds: now });
    expect(result.valid).toBe(true);
  });

  it('reports which step matched', () => {
    // The caller persists this to refuse a replay of the same code.
    const result = verifyTotpCode(secret, codeAt(now), { atSeconds: now });
    expect(result).toEqual({ valid: true, step: totpStepAt(now) });
  });

  it('accepts a code from one step earlier', () => {
    // The realistic case: the code was displayed, then the user typed for 20
    // seconds and the window rolled over mid-entry.
    const previous = codeAt(now - TOTP_PERIOD_SECONDS);
    const result = verifyTotpCode(secret, previous, { atSeconds: now });
    expect(result).toEqual({ valid: true, step: totpStepAt(now) - 1 });
  });

  it('accepts a code from one step later, for a phone clock running fast', () => {
    const next = codeAt(now + TOTP_PERIOD_SECONDS);
    const result = verifyTotpCode(secret, next, { atSeconds: now });
    expect(result).toEqual({ valid: true, step: totpStepAt(now) + 1 });
  });

  it('rejects codes two steps away', () => {
    // The window is bounded. Without this the replay opportunity grows without
    // limit and the second factor stops being time-based in any meaningful sense.
    expect(verifyTotpCode(secret, codeAt(now - 2 * TOTP_PERIOD_SECONDS), { atSeconds: now }).valid).toBe(
      false,
    );
    expect(verifyTotpCode(secret, codeAt(now + 2 * TOTP_PERIOD_SECONDS), { atSeconds: now }).valid).toBe(
      false,
    );
  });

  it('honours a wider skew when asked', () => {
    const older = codeAt(now - 2 * TOTP_PERIOD_SECONDS);
    expect(verifyTotpCode(secret, older, { atSeconds: now, skewSteps: 2 }).valid).toBe(true);
  });

  it('tolerates whitespace and hyphens in what the user typed', () => {
    const code = codeAt(now);
    const spaced = `${code.slice(0, 3)} ${code.slice(3)}`;
    const hyphenated = `${code.slice(0, 3)}-${code.slice(3)}`;
    expect(verifyTotpCode(secret, spaced, { atSeconds: now }).valid).toBe(true);
    expect(verifyTotpCode(secret, hyphenated, { atSeconds: now }).valid).toBe(true);
  });

  it('rejects anything that is not six digits', () => {
    for (const bad of ['', '12345', '1234567', 'abcdef', '12 34', '12345a', '-12345']) {
      expect(verifyTotpCode(secret, bad, { atSeconds: now }).valid).toBe(false);
    }
  });

  it('rejects a wrong code', () => {
    // Derived rather than hardcoded: any literal chosen here has a small chance of
    // colliding with one of the three codes valid in this window, which would make
    // the test permanently and confusingly wrong for one fixed secret.
    const accepted = new Set([
      codeAt(now - TOTP_PERIOD_SECONDS),
      codeAt(now),
      codeAt(now + TOTP_PERIOD_SECONDS),
    ]);
    const wrong = Array.from({ length: 20 }, (_, index) => String(index % 10).repeat(6)).find(
      (candidate) => !accepted.has(candidate),
    );

    expect(wrong).toBeDefined();
    expect(verifyTotpCode(secret, wrong as string, { atSeconds: now }).valid).toBe(false);
  });

  it('rejects everything when the secret is undecodable', () => {
    expect(verifyTotpCode('!!!not-base32!!!', '123456', { atSeconds: now }).valid).toBe(false);
  });

  it('does not consider negative steps near the unix epoch', () => {
    // Only reachable in tests and on a badly wrong clock, but a negative counter
    // would be written to an unsigned 64-bit field and throw.
    expect(() => verifyTotpCode(secret, '123456', { atSeconds: 5 })).not.toThrow();
  });
});

describe('totpAuthUri', () => {
  const uri = totpAuthUri({
    secret: 'GEZDGNBVGY3TQOJQ',
    accountName: 'lena@northwind.test',
    issuer: 'AI FieldOps',
  });

  it('uses the otpauth totp scheme', () => {
    expect(uri.startsWith('otpauth://totp/')).toBe(true);
  });

  it('carries the parameters authenticator apps read', () => {
    expect(uri).toContain('secret=GEZDGNBVGY3TQOJQ');
    expect(uri).toContain('algorithm=SHA1');
    expect(uri).toContain('digits=6');
    expect(uri).toContain('period=30');
  });

  it('states the issuer in both the label and the query', () => {
    // Older apps read the label, newer ones the parameter. Omitting either gives
    // entries that all display as "Unknown".
    expect(uri).toContain(encodeURIComponent('AI FieldOps:lena@northwind.test'));
    // URLSearchParams encodes spaces as + in query strings (application/x-www-form-urlencoded),
    // which is valid per the URL spec. Authenticator apps handle both forms.
    expect(uri).toContain('issuer=AI+FieldOps');
  });

  it('escapes the label as a path segment, not as a form field', () => {
    // URLSearchParams would encode the space as `+`, which some apps display
    // literally.
    expect(uri).not.toContain('AI+FieldOps:');
  });

  it('round-trips through URL parsing', () => {
    const parsed = new URL(uri);
    expect(parsed.protocol).toBe('otpauth:');
    expect(parsed.searchParams.get('secret')).toBe('GEZDGNBVGY3TQOJQ');
    expect(parsed.searchParams.get('issuer')).toBe('AI FieldOps');
  });
});
