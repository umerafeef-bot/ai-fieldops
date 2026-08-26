import { describe, expect, it } from 'vitest';
import {
  SIDEBAR_COLLAPSED,
  SIDEBAR_COOKIE,
  SIDEBAR_EXPANDED,
  parseSidebarCookie,
  sidebarCookieValue,
} from './sidebar-state';

/**
 * The sidebar preference is written by the browser and read by the server on the next
 * request, so writer and reader must agree exactly or the first paint flips width and
 * the page visibly jumps. That round trip is the whole point of this file.
 */
describe('sidebar preference cookie', () => {
  it('survives the round trip in both states', () => {
    for (const collapsed of [true, false]) {
      const header = sidebarCookieValue(collapsed);
      const value = header.split(';')[0]?.split('=')[1];
      expect(parseSidebarCookie(value)).toBe(collapsed);
    }
  });

  it('writes the key the server reads', () => {
    expect(sidebarCookieValue(true).startsWith(`${SIDEBAR_COOKIE}=`)).toBe(true);
    expect(sidebarCookieValue(true)).toContain(SIDEBAR_COLLAPSED);
    expect(sidebarCookieValue(false)).toContain(SIDEBAR_EXPANDED);
  });

  it('is scoped to the whole site and outlives the tab', () => {
    const header = sidebarCookieValue(true);
    expect(header).toContain('path=/');
    expect(header).toMatch(/max-age=\d{6,}/i);
    expect(header.toLowerCase()).toContain('samesite=lax');
  });

  it('carries no authority, so it is deliberately readable by scripts', () => {
    // No HttpOnly and no Secure: the client has to write it, and a layout width is
    // not a credential. Adding `secure` would break the preference on plain-HTTP
    // local development for no security gain.
    const header = sidebarCookieValue(true).toLowerCase();
    expect(header).not.toContain('httponly');
    expect(header).not.toContain('secure');
  });

  it('defaults to expanded for anything it does not recognise', () => {
    // A first-time visitor, a cleared cookie jar or a tampered value should all get
    // the full navigation rather than a mystery collapsed rail.
    for (const value of [undefined, '', 'true', 'COLLAPSED', 'expanded', '1']) {
      expect(parseSidebarCookie(value)).toBe(false);
    }
    expect(parseSidebarCookie(SIDEBAR_COLLAPSED)).toBe(true);
  });
});
