// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { decryptSecret, encryptSecret } from './crypto';

/**
 * Node environment is required: this module imports `env/server`, which refuses to
 * load where `window` exists. See the note in `env/server.test.ts`.
 *
 * Assertions are properties, not fixed expected values — every output here is either
 * random or keyed to AUTH_SECRET, so a hardcoded ciphertext would only prove the
 * test was written after the code.
 */

/** Re-encodes a stored ciphertext with one byte of the given segment flipped. */
function tamper(stored: string, segment: 1 | 2 | 3): string {
  const parts = stored.split('.');
  const raw = Buffer.from(parts[segment] ?? '', 'base64url');
  raw[0] = raw[0] === undefined ? 0 : raw[0] ^ 0x01;
  parts[segment] = raw.toString('base64url');
  return parts.join('.');
}

describe('secret encryption', () => {
  it('round-trips a TOTP secret', () => {
    const secret = 'JBSWY3DPEHPK3PXP';
    expect(decryptSecret(encryptSecret(secret))).toBe(secret);
  });

  it('round-trips non-ASCII and single-character values', () => {
    expect(decryptSecret(encryptSecret('naïve—secret'))).toBe('naïve—secret');
    expect(decryptSecret(encryptSecret('x'))).toBe('x');
  });

  it('never produces the same ciphertext twice', () => {
    // A fresh IV per encryption. Nonce reuse under GCM is catastrophic — it leaks
    // the XOR of plaintexts and can expose the authentication key itself.
    const outputs = new Set(Array.from({ length: 100 }, () => encryptSecret('same-input')));
    expect(outputs.size).toBe(100);
  });

  it('does not contain the plaintext', () => {
    expect(encryptSecret('JBSWY3DPEHPK3PXP')).not.toContain('JBSWY3DPEHPK3PXP');
  });

  it('emits a versioned four-part format', () => {
    const parts = encryptSecret('secret').split('.');
    expect(parts).toHaveLength(4);
    expect(parts[0]).toBe('v1');
  });

  it('rejects a tampered ciphertext rather than returning wrong plaintext', () => {
    // The property GCM buys over CBC, and the reason to assert it explicitly:
    // authenticated decryption must fail closed.
    expect(decryptSecret(tamper(encryptSecret('JBSWY3DPEHPK3PXP'), 2))).toBeNull();
  });

  it('rejects a tampered authentication tag', () => {
    expect(decryptSecret(tamper(encryptSecret('secret'), 3))).toBeNull();
  });

  it('rejects a tampered IV', () => {
    expect(decryptSecret(tamper(encryptSecret('secret'), 1))).toBeNull();
  });

  it('rejects malformed stored values without throwing', () => {
    // A corrupt row must read as "second factor unsatisfied", never as a 500 in the
    // middle of a login.
    for (const bad of [
      '',
      'not-a-ciphertext',
      'v1.only.three',
      'v1.a.b.c.d',
      'v2.aaaa.bbbb.cccc',
      'v1....',
      'v1.!!!.!!!.!!!',
    ]) {
      expect(decryptSecret(bad)).toBeNull();
    }
  });

  it('rejects a ciphertext whose IV is the wrong length', () => {
    const parts = encryptSecret('secret').split('.');
    parts[1] = Buffer.alloc(8).toString('base64url');
    expect(decryptSecret(parts.join('.'))).toBeNull();
  });

  it('rejects a ciphertext whose tag is the wrong length', () => {
    const parts = encryptSecret('secret').split('.');
    parts[3] = Buffer.alloc(8).toString('base64url');
    expect(decryptSecret(parts.join('.'))).toBeNull();
  });
});
