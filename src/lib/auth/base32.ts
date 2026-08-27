/**
 * Base32, RFC 4648.
 *
 * Needed because every authenticator app exchanges TOTP secrets in base32 — a
 * convention from RFC 4226, chosen so a secret can be read aloud or typed by hand
 * without case confusion. Base64 would be shorter and useless here.
 *
 * Dependency-free and pure: no Node crypto, no environment access, so this is
 * testable in isolation against the published RFC vectors.
 */

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/**
 * Encodes without `=` padding.
 *
 * Padding is legal but authenticator QR payloads conventionally omit it, and a
 * trailing `=` inside a URL query parameter is one more thing to escape.
 */
export function base32Encode(data: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let output = '';

  for (const byte of data) {
    value = (value << 8) | byte;
    bits += 8;

    while (bits >= 5) {
      output += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  // Flush the remaining 1–4 bits, left-aligned into a final character.
  if (bits > 0) {
    output += ALPHABET[(value << (5 - bits)) & 31];
  }

  return output;
}

/**
 * Decodes base32, or returns null if the input is not valid base32.
 *
 * Tolerant of the three things humans and other apps actually do: lowercase,
 * spaces or hyphens used as grouping, and `=` padding. Intolerant of characters
 * outside the alphabet — `0`, `1` and `8` are excluded from base32 precisely
 * because they are misread as `O`, `I` and `B`, so accepting them would mean
 * silently decoding a secret the user did not type.
 *
 * Leftover bits in a final partial character are ignored rather than rejected.
 * Strict canonical decoding would reject secrets exported by some authenticator
 * apps, and the cost of leniency here is nil: a secret that decodes to the wrong
 * bytes simply fails to produce matching codes.
 */
export function base32Decode(input: string): Uint8Array | null {
  const cleaned = input
    .replace(/[\s-]+/g, '')
    .replace(/=+$/, '')
    .toUpperCase();

  if (cleaned.length === 0) return new Uint8Array(0);

  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (const char of cleaned) {
    const index = ALPHABET.indexOf(char);
    if (index === -1) return null;

    value = (value << 5) | index;
    bits += 5;

    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  return new Uint8Array(bytes);
}
