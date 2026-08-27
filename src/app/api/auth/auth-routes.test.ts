// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { NextResponse } from 'next/server';
import { withSecureHeaders, applyHsts } from '@/lib/security/headers';

describe('secure headers', () => {
  it('are present on API responses', () => {
    const response = NextResponse.json({ ok: true }, { status: 200 });
    const secured = withSecureHeaders(applyHsts(response, false));

    expect(secured.headers.get('x-content-type-options')).toBe('nosniff');
    expect(secured.headers.get('x-frame-options')).toBe('DENY');
    expect(secured.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(secured.headers.get('cache-control')).toBe('no-store');
  });
});
