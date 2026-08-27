import { createHmac, randomBytes } from 'node:crypto';
import { base32Decode, base32Encode } from './base32';

/**
 * TOTP — RFC 6238, on top of HOTP — RFC 4226.
 *
 * Implemented directly rather than pulled from a package. The algorithm is an
 * HMAC, a documented truncation, and a modulo; it is under fifty lines, and RFC 6238
 * publishes official test vectors, so a local implementation can be *proven*
 * correct against the standard. A dependency could only be trusted to be correct.
 * Given this is the second factor protecting every account, the trade favours the
 * version whose correctness is demonstrated in the repository.
 *
 * Pure and environment-free on purpose: the shared secret arrives as an argument,
 * decrypted by the caller. This module never touches the database, the request, or
 * AUTH_SECRET.
 */

/** RFC 6238 default. Also what every authenticator app assumes. */
export const TOTP_PERIOD_SECONDS = 30;

/** Six digits is the universal convention; eight exists but confuses users. */
export const TOTP_DIGITS = 6;

/**
 * SHA-1, deliberately.
 *
 * SHA-1 is broken for collision resistance, which is irrelevant here: HMAC-SHA1
 * relies on preimage resistance and remains sound, and RFC 6238 specifies it as the
 * default. More to the point, Google Authenticator and most hardware tokens ignore
 * the `algorithm` parameter entirely and assume SHA-1 — so choosing SHA-256 would
 * produce codes that silently never match for a large share of users. That is a
 * worse security outcome than the theoretical gain.
 */
export const TOTP_ALGORITHM = 'sha1';

/** 160 bits, as RFC 4226 §4 requires. Encodes to exactly 32 base32 characters. */
export const TOTP_SECRET_BYTES = 20;

/**
 * Accept the neighbouring steps as well as the current one.
 *
 * One step either side means a user whose phone clock is up to 30 seconds off, or
 * who starts typing at second 29, still gets in. It widens the window a stolen code
 * is usable in from 30 to 90 seconds, which is why `verifyTotpCode` reports the
 * matched step so the caller can refuse a replay.
 */
export const TOTP_SKEW_STEPS = 1;

export type TotpOptions = {
  readonly digits?: number;
  readonly periodSeconds?: number;
  /** Unix seconds. Injectable so tests are not at the mercy of the wall clock. */
  readonly atSeconds?: number;
};

/** A fresh shared secret, base32-encoded for display and QR encoding. */
export function generateTotpSecret(): string {
  return base32Encode(randomBytes(TOTP_SECRET_BYTES));
}

/** The counter value for a moment in time. */
export function totpStepAt(atSeconds: number, periodSeconds = TOTP_PERIOD_SECONDS): number {
  return Math.floor(atSeconds / periodSeconds);
}

function counterToBuffer(counter: number): Buffer {
  // Eight-byte big-endian, per RFC 4226. Written via BigInt because a step number
  // exceeds 32 bits well before the sun burns out, and `writeUInt32BE` twice is
  // where off-by-one endianness bugs come from.
  const buffer = Buffer.alloc(8);
  buffer.writeBigUInt64BE(BigInt(counter));
  return buffer;
}

/**
 * The HOTP code for an explicit counter value.
 *
 * Returns null when the secret is not decodable, rather than throwing — a corrupt
 * stored secret must read as "no valid code", the same way a corrupt password hash
 * reads as "wrong password".
 */
export function hotpCode(secret: string, counter: number, digits = TOTP_DIGITS): string | null {
  const key = base32Decode(secret);
  if (key === null || key.length === 0) return null;

  const digest = createHmac(TOTP_ALGORITHM, key).update(counterToBuffer(counter)).digest();

  // Dynamic truncation, RFC 4226 §5.3. The low four bits of the final byte choose
  // where in the digest to read from, which is what stops the code being a fixed
  // window onto the HMAC.
  const offset = (digest[digest.length - 1] ?? 0) & 0x0f;

  const binary =
    (((digest[offset] ?? 0) & 0x7f) << 24) |
    (((digest[offset + 1] ?? 0) & 0xff) << 16) |
    (((digest[offset + 2] ?? 0) & 0xff) << 8) |
    ((digest[offset + 3] ?? 0) & 0xff);

  return String(binary % 10 ** digits).padStart(digits, '0');
}

/** The current code. Exposed for enrolment confirmation and for tests. */
export function totpCode(secret: string, options: TotpOptions = {}): string | null {
  const {
    digits = TOTP_DIGITS,
    periodSeconds = TOTP_PERIOD_SECONDS,
    atSeconds = Math.floor(Date.now() / 1000),
  } = options;

  return hotpCode(secret, totpStepAt(atSeconds, periodSeconds), digits);
}

/**
 * The outcome of a verification.
 *
 * `step` is returned on success so the caller can persist it and reject a second
 * use of the same code. Without that, the ±1 step window leaves a 90-second replay
 * opportunity for a code captured by phishing or shoulder-surfing — the single
 * most commonly omitted part of a TOTP implementation.
 */
export type TotpVerification = { readonly valid: false } | { readonly valid: true; readonly step: number };

const INVALID: TotpVerification = { valid: false };

/**
 * Verifies a submitted code against the secret.
 *
 * Candidate steps are checked oldest-first and the loop does not exit early on a
 * match, so the work done is independent of *which* step matched. Comparison is on
 * fixed-width numeric strings of identical length, so a plain `===` leaks nothing
 * an attacker can use — and unlike a password, a TOTP code is single-use and
 * expires in seconds.
 */
export function verifyTotpCode(
  secret: string,
  submitted: string,
  options: TotpOptions & { readonly skewSteps?: number } = {},
): TotpVerification {
  const {
    digits = TOTP_DIGITS,
    periodSeconds = TOTP_PERIOD_SECONDS,
    atSeconds = Math.floor(Date.now() / 1000),
    skewSteps = TOTP_SKEW_STEPS,
  } = options;

  // Users copy codes with a space in the middle from some apps, and the keypad on
  // a phone makes stray whitespace easy. Strip it before validating the shape.
  const normalized = submitted.replace(/[\s-]+/g, '');
  if (normalized.length !== digits || !/^\d+$/.test(normalized)) return INVALID;

  const currentStep = totpStepAt(atSeconds, periodSeconds);
  let matchedStep: number | null = null;

  for (let offset = -skewSteps; offset <= skewSteps; offset += 1) {
    const step = currentStep + offset;
    if (step < 0) continue;

    const candidate = hotpCode(secret, step, digits);
    if (candidate !== null && candidate === normalized) {
      matchedStep = step;
    }
  }

  return matchedStep === null ? INVALID : { valid: true, step: matchedStep };
}

/**
 * The `otpauth://` URI an authenticator app consumes, usually via QR code.
 *
 * The label is `Issuer:account` and `issuer` is *also* sent as a parameter. That
 * duplication is required by the de-facto spec: older apps read the label, newer
 * ones read the parameter, and omitting either produces entries that all read
 * "Unknown" once a user has more than one account.
 */
export function totpAuthUri(options: {
  readonly secret: string;
  readonly accountName: string;
  readonly issuer: string;
}): string {
  const label = `${options.issuer}:${options.accountName}`;

  const params = new URLSearchParams({
    secret: options.secret,
    issuer: options.issuer,
    algorithm: TOTP_ALGORITHM.toUpperCase(),
    digits: String(TOTP_DIGITS),
    period: String(TOTP_PERIOD_SECONDS),
  });

  // encodeURIComponent, not URLSearchParams, for the path label: the latter encodes
  // a space as `+`, which is wrong in a URI path segment and shows up literally in
  // some authenticator apps.
  return `otpauth://totp/${encodeURIComponent(label)}?${params.toString()}`;
}
