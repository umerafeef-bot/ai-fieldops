import { describe, expect, it } from 'vitest';
import {
  RECOVERY_CODE_ALPHABET,
  RECOVERY_CODE_COUNT,
  RECOVERY_CODE_LENGTH,
  formatRecoveryCode,
  generateRecoveryCode,
  generateRecoveryCodes,
  hashRecoveryCode,
  isWellFormedRecoveryCode,
  normalizeRecoveryCode,
} from './recovery-codes';

const AMBIGUOUS = ['0', '1', 'i', 'l', 'o', 'u'] as const;

describe('the alphabet', () => {
  it('has exactly 30 distinct characters', () => {
    // The entropy claim in the module docblock — and therefore the decision to hash
    // these with SHA-256 rather than scrypt — depends on this number.
    expect(RECOVERY_CODE_ALPHABET).toHaveLength(30);
    expect(new Set(RECOVERY_CODE_ALPHABET).size).toBe(30);
  });

  it('excludes every character pair people mistranscribe', () => {
    for (const char of AMBIGUOUS) {
      expect(RECOVERY_CODE_ALPHABET).not.toContain(char);
    }
  });

  it('clears 78 bits of entropy at the configured length', () => {
    const bits = Math.log2(RECOVERY_CODE_ALPHABET.length ** RECOVERY_CODE_LENGTH);
    expect(bits).toBeGreaterThan(78);
  });
});

describe('generateRecoveryCode', () => {
  it('produces four groups of four', () => {
    expect(generateRecoveryCode()).toMatch(/^[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}$/);
  });

  it('only ever emits alphabet characters', () => {
    for (let index = 0; index < 200; index += 1) {
      for (const char of normalizeRecoveryCode(generateRecoveryCode())) {
        expect(RECOVERY_CODE_ALPHABET).toContain(char);
      }
    }
  });

  it('does not repeat', () => {
    const codes = new Set(Array.from({ length: 500 }, () => generateRecoveryCode()));
    expect(codes.size).toBe(500);
  });

  it('can reach every character in the alphabet', () => {
    // A rejection-sampling bound that is off by one silently makes the tail of the
    // alphabet unreachable, which costs entropy without any visible symptom. Across
    // ~48k characters, every one of the 30 should appear.
    const seen = new Set<string>();
    for (let index = 0; index < 3_000; index += 1) {
      for (const char of normalizeRecoveryCode(generateRecoveryCode())) seen.add(char);
    }
    expect(seen.size).toBe(RECOVERY_CODE_ALPHABET.length);
  });
});

describe('generateRecoveryCodes', () => {
  it('returns ten codes by default', () => {
    expect(generateRecoveryCodes()).toHaveLength(RECOVERY_CODE_COUNT);
  });

  it('honours an explicit count', () => {
    expect(generateRecoveryCodes(3)).toHaveLength(3);
    expect(generateRecoveryCodes(0)).toHaveLength(0);
  });

  it('returns distinct codes within a set', () => {
    const codes = generateRecoveryCodes(10);
    expect(new Set(codes).size).toBe(10);
  });
});

describe('formatRecoveryCode', () => {
  it('groups in fours', () => {
    expect(formatRecoveryCode('abcdefghjkmnpqrs')).toBe('abcd-efgh-jkmn-pqrs');
  });

  it('leaves a short trailing group intact rather than padding it', () => {
    expect(formatRecoveryCode('abcdef')).toBe('abcd-ef');
    expect(formatRecoveryCode('abcd')).toBe('abcd');
    expect(formatRecoveryCode('')).toBe('');
  });
});

describe('normalizeRecoveryCode', () => {
  it('strips the display separators', () => {
    expect(normalizeRecoveryCode('abcd-efgh-jkmn-pqrs')).toBe('abcdefghjkmnpqrs');
  });

  it('accepts what a person retyping from paper actually produces', () => {
    for (const messy of [
      'ABCD-EFGH-JKMN-PQRS',
      'abcd efgh jkmn pqrs',
      '  abcd-efgh-jkmn-pqrs  ',
      'ABCD efgh-JKMN pqrs',
      'abcd--efgh--jkmn--pqrs',
    ]) {
      expect(normalizeRecoveryCode(messy)).toBe('abcdefghjkmnpqrs');
    }
  });
});

describe('isWellFormedRecoveryCode', () => {
  it('accepts freshly generated codes', () => {
    for (const code of generateRecoveryCodes(20)) {
      expect(isWellFormedRecoveryCode(code)).toBe(true);
    }
  });

  it('accepts codes typed without separators or in capitals', () => {
    const code = generateRecoveryCode();
    expect(isWellFormedRecoveryCode(normalizeRecoveryCode(code).toUpperCase())).toBe(true);
  });

  it('rejects the wrong length', () => {
    expect(isWellFormedRecoveryCode('abcd-efgh-jkmn-pqr')).toBe(false);
    expect(isWellFormedRecoveryCode('abcd-efgh-jkmn-pqrst')).toBe(false);
    expect(isWellFormedRecoveryCode('')).toBe(false);
  });

  it('rejects characters the generator cannot produce', () => {
    // Includes the ambiguous set: a code containing `l` was mistranscribed, and
    // accepting it would mean comparing a hash that can never match.
    for (const char of AMBIGUOUS) {
      expect(isWellFormedRecoveryCode(`${char}bcdefghjkmnpqrs`)).toBe(false);
    }
    expect(isWellFormedRecoveryCode('abcd!efghjkmnpqr')).toBe(false);
  });
});

describe('hashRecoveryCode', () => {
  it('is invariant to formatting and case', () => {
    // The property that lets one function serve both storage and verification.
    const canonical = hashRecoveryCode('abcdefghjkmnpqrs');
    expect(hashRecoveryCode('abcd-efgh-jkmn-pqrs')).toBe(canonical);
    expect(hashRecoveryCode('ABCD EFGH JKMN PQRS')).toBe(canonical);
    expect(hashRecoveryCode('  abcd-efgh-jkmn-pqrs ')).toBe(canonical);
  });

  it('separates distinct codes', () => {
    expect(hashRecoveryCode('abcdefghjkmnpqrs')).not.toBe(hashRecoveryCode('abcdefghjkmnpqrt'));
  });

  it('does not store the code itself', () => {
    const code = generateRecoveryCode();
    const hash = hashRecoveryCode(code);
    expect(hash).not.toContain(normalizeRecoveryCode(code));
    expect(hash).toHaveLength(43);
  });
});
