// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  hashPassword,
  needsRehash,
  passwordHashingParameters,
  passwordSchema,
  verifyPassword,
} from './password';

/**
 * Node environment rather than jsdom: this module is `node:crypto` all the way down
 * and there is no reason to run it through a DOM.
 *
 * scrypt at production parameters costs roughly 100 ms per call by design, so these
 * tests hash sparingly and reuse the results.
 */
const GOOD = 'correct-horse-battery-staple';

describe('password policy', () => {
  it('sets a floor of twelve characters and no low ceiling', () => {
    expect(PASSWORD_MIN_LENGTH).toBe(12);
    expect(PASSWORD_MAX_LENGTH).toBeGreaterThanOrEqual(64);
  });

  it('rejects short passwords and accepts a passphrase', () => {
    expect(passwordSchema.safeParse('short').success).toBe(false);
    expect(passwordSchema.safeParse('a'.repeat(PASSWORD_MIN_LENGTH - 1)).success).toBe(false);
    expect(passwordSchema.safeParse(GOOD).success).toBe(true);
  });

  it('does not let whitespace pad a password to length', () => {
    expect(passwordSchema.safeParse(`  abc  ${' '.repeat(20)}`).success).toBe(false);
  });

  it('rejects the handful of passwords an attacker tries first', () => {
    for (const weak of ['password123', 'PASSWORD123', 'fieldops123', 'qwertyuiop']) {
      expect(passwordSchema.safeParse(weak).success).toBe(false);
    }
  });

  it('rejects an absurdly long input rather than hashing it', () => {
    // Unbounded input into a deliberately expensive function is a denial-of-service
    // invitation.
    expect(passwordSchema.safeParse('a'.repeat(PASSWORD_MAX_LENGTH + 1)).success).toBe(false);
  });

  it('explains the failure without echoing the password back', () => {
    const result = passwordSchema.safeParse('password123');
    expect(result.success).toBe(false);
    if (!result.success) {
      const messages = result.error.issues.map((issue) => issue.message).join(' ');
      expect(messages).not.toContain('password123');
      expect(messages.length).toBeGreaterThan(0);
    }
  });
});

describe('hashPassword', () => {
  it('produces a self-describing, versioned record', async () => {
    const stored = await hashPassword(GOOD);
    const parts = stored.split('$');
    expect(parts[0]).toBe(passwordHashingParameters.algorithm);
    expect(Number(parts[1])).toBe(passwordHashingParameters.N);
    expect(Number(parts[2])).toBe(passwordHashingParameters.r);
    expect(Number(parts[3])).toBe(passwordHashingParameters.p);
    expect(parts).toHaveLength(6);
    // base64url only: no '+', '/' or '=' to survive being pasted into a URL or a
    // psql prompt.
    expect(parts[4]).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(parts[5]).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('never stores the password itself', async () => {
    const stored = await hashPassword(GOOD);
    expect(stored).not.toContain(GOOD);
    expect(stored.toLowerCase()).not.toContain('horse');
  });

  it('salts every hash, so identical passwords do not collide in the table', async () => {
    const [a, b] = await Promise.all([hashPassword(GOOD), hashPassword(GOOD)]);
    expect(a).not.toBe(b);
    // Same parameters, different salt.
    expect(a.split('$').slice(0, 4)).toEqual(b.split('$').slice(0, 4));
    expect(a.split('$')[4]).not.toBe(b.split('$')[4]);
  });

  it('refuses to hash a password that violates the policy', async () => {
    // Failing closed here means a weak password cannot enter the database through a
    // code path that forgot to validate first.
    await expect(hashPassword('short')).rejects.toThrow();
  });
});

describe('verifyPassword', () => {
  it('accepts the right password and rejects a near miss', async () => {
    const stored = await hashPassword(GOOD);
    expect(await verifyPassword(GOOD, stored)).toBe(true);
    expect(await verifyPassword(`${GOOD}!`, stored)).toBe(false);
    expect(await verifyPassword(GOOD.toUpperCase(), stored)).toBe(false);
  });

  it('treats unicode the same however the accents were typed', async () => {
    // Composed vs decomposed é: the same passphrase from a Mac and from Windows must
    // verify identically, or the user is locked out of their own account.
    const composed = 'caf\u00e9-br\u00fbl\u00e9-mot-de-passe'.normalize('NFC');
    const decomposed = composed.normalize('NFD');
    // Genuinely different byte sequences for the same text.
    expect(decomposed).not.toBe(composed);
    expect(decomposed.length).toBeGreaterThan(composed.length);

    const stored = await hashPassword(composed);
    expect(await verifyPassword(decomposed, stored)).toBe(true);
  });

  it('reads a malformed or empty record as a failed login, not an exception', async () => {
    // A corrupt row must not crash the sign-in route or reveal that the account
    // exists.
    for (const bad of [
      '',
      'not-a-hash',
      'scrypt$32768$8$1$onlyfiveparts',
      'scrypt$0$0$0$c2FsdA$aGFzaA',
      'argon2id$1$2$3$c2FsdA$aGFzaA',
      '$'.repeat(5),
    ]) {
      await expect(verifyPassword(GOOD, bad)).resolves.toBe(false);
    }
  });

  it('rejects an over-long candidate before spending CPU on it', async () => {
    // The guard exists so an attacker cannot make us burn 100 ms of memory-hard work
    // per megabyte they post. Asserted as behaviour rather than with a stopwatch,
    // since a timing assertion here would be flaky on a loaded machine.
    const stored = await hashPassword(GOOD);
    expect(await verifyPassword('a'.repeat(PASSWORD_MAX_LENGTH + 1), stored)).toBe(false);
  });
});

describe('needsRehash', () => {
  it('leaves a current hash alone', async () => {
    expect(needsRehash(await hashPassword(GOOD))).toBe(false);
  });

  it('flags a hash made with weaker parameters, so login can upgrade it', () => {
    const weaker = `scrypt$16384$8$1$${Buffer.from('salt').toString('base64url')}$${Buffer.from(
      'hash',
    ).toString('base64url')}`;
    expect(needsRehash(weaker)).toBe(true);
  });

  it('flags anything it cannot parse, failing towards a rewrite', () => {
    expect(needsRehash('')).toBe(true);
    expect(needsRehash('bcrypt$2b$12$abcdef')).toBe(true);
  });
});
