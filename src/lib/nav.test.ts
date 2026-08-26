import type { UserRole } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import {
  MOBILE_NAV_LIMIT,
  NAV_GROUPS,
  breadcrumbsFor,
  isActivePath,
  mobileNavItemsFor,
  navGroupsFor,
  navItemsFor,
} from './nav';
import { PERMISSIONS, ROLE_META, can, homeFor } from './rbac';

/**
 * Navigation is generated from the permission table rather than maintained beside it,
 * so these tests are really about one claim: a link cannot exist for something the
 * server would refuse. That claim is worth testing because the failure mode is a user
 * clicking a link they can see and being told no.
 */
const ROLES = Object.keys(ROLE_META) as UserRole[];

describe('navigation catalogue', () => {
  it('gates every item on a permission that actually exists', () => {
    const catalogue = new Set<string>(PERMISSIONS);
    for (const group of NAV_GROUPS) {
      for (const item of group.items) {
        expect(catalogue.has(item.permission)).toBe(true);
      }
    }
  });

  it('uses a unique absolute href per destination', () => {
    const hrefs = NAV_GROUPS.flatMap((group) => group.items.map((item) => item.href));
    expect(new Set(hrefs).size).toBe(hrefs.length);
    for (const href of hrefs) {
      expect(href).toMatch(/^\/[a-z0-9/-]*$/);
      expect(href.endsWith('/')).toBe(false);
    }
  });

  it('gives every item a label and a description, since both appear in the UI', () => {
    for (const group of NAV_GROUPS) {
      expect(new Set(group.items.map((i) => i.label)).size).toBe(group.items.length);
      for (const item of group.items) {
        expect(item.label.length).toBeGreaterThan(2);
        expect(item.description ?? '').not.toBe('');
      }
    }
    expect(new Set(NAV_GROUPS.map((g) => g.id)).size).toBe(NAV_GROUPS.length);
  });
});

describe('per-role navigation', () => {
  it('never shows an item the role is not permitted to use', () => {
    for (const role of ROLES) {
      for (const item of navItemsFor(role)) {
        expect(can(role, item.permission)).toBe(true);
        expect(item.visibleTo === undefined || item.visibleTo.includes(role)).toBe(true);
      }
    }
  });

  it('shows every item the role is permitted to use, unless explicitly restricted', () => {
    // The other direction. Without it, a permission could be granted and the screen
    // silently unreachable — a bug that looks like nothing at all.
    for (const role of ROLES) {
      const visible = new Set(navItemsFor(role).map((item) => item.href));
      for (const group of NAV_GROUPS) {
        for (const item of group.items) {
          const restricted = item.visibleTo !== undefined && !item.visibleTo.includes(role);
          if (can(role, item.permission) && !restricted) {
            expect(visible.has(item.href)).toBe(true);
          }
        }
      }
    }
  });

  it('drops empty groups instead of rendering a heading with nothing under it', () => {
    for (const role of ROLES) {
      for (const group of navGroupsFor(role)) {
        expect(group.items.length).toBeGreaterThan(0);
      }
    }
    // Administration exists for exactly one role.
    expect(navGroupsFor('ADMIN').map((g) => g.id)).toContain('administration');
    expect(navGroupsFor('MANAGER').map((g) => g.id)).not.toContain('administration');
    expect(navGroupsFor('TECHNICIAN').map((g) => g.id)).not.toContain('administration');
    expect(navGroupsFor('CUSTOMER').map((g) => g.id)).not.toContain('administration');
  });

  it('leaves no role with an empty sidebar', () => {
    for (const role of ROLES) {
      expect(navItemsFor(role).length).toBeGreaterThan(1);
    }
  });

  it('lands every role on a page its own navigation offers', () => {
    // The invariant that keeps sign-in from delivering someone to a 404.
    for (const role of ROLES) {
      const hrefs = navItemsFor(role).map((item) => item.href);
      expect(hrefs).toContain(homeFor(role));
    }
  });

  it('gives a technician their own work and hides the dispatcher view', () => {
    const hrefs = navItemsFor('TECHNICIAN').map((item) => item.href);
    expect(hrefs).toContain('/my-work');
    expect(hrefs).not.toContain('/dispatch');
    expect(hrefs).not.toContain('/analytics');
    expect(navItemsFor('MANAGER').map((i) => i.href)).not.toContain('/my-work');
  });
});

describe('mobile navigation', () => {
  it('never exceeds the thumb budget, and only promotes primary destinations', () => {
    for (const role of ROLES) {
      const mobile = mobileNavItemsFor(role);
      const desktop = new Set(navItemsFor(role).map((item) => item.href));
      expect(mobile.length).toBeLessThanOrEqual(MOBILE_NAV_LIMIT);
      expect(mobile.length).toBeGreaterThan(0);
      for (const item of mobile) {
        expect(item.primary).toBe(true);
        expect(desktop.has(item.href)).toBe(true);
      }
    }
  });

  it('puts the technician’s own work first, because that is the whole screen', () => {
    // Technicians are the mobile-first users; the first tab is the one they open.
    expect(mobileNavItemsFor('TECHNICIAN')[0]?.href).toBe('/my-work');
  });
});

describe('isActivePath', () => {
  it('matches exactly, and matches children', () => {
    expect(isActivePath('/requests', '/requests')).toBe(true);
    expect(isActivePath('/requests', '/requests/rq_7f3a')).toBe(true);
    expect(isActivePath('/requests', '/requests/rq_7f3a/edit')).toBe(true);
  });

  it('respects segment boundaries, so a sibling route does not light up', () => {
    // The bug this prevents: `/admin/users` highlighting for `/admin/usergroups`.
    expect(isActivePath('/admin/users', '/admin/usergroups')).toBe(false);
    expect(isActivePath('/jobs', '/jobs-archive')).toBe(false);
    expect(isActivePath('/requests', '/request')).toBe(false);
  });

  it('does not treat the root as an ancestor of everything', () => {
    expect(isActivePath('/dashboard', '/')).toBe(false);
  });
});

describe('breadcrumbsFor', () => {
  it('builds a cumulative trail of hrefs', () => {
    const trail = breadcrumbsFor('ADMIN', '/admin/users/usr_91b2');
    expect(trail.map((crumb) => crumb.href)).toEqual([
      '/admin',
      '/admin/users',
      '/admin/users/usr_91b2',
    ]);
  });

  it('prefers the navigation label over a guess at the segment', () => {
    const trail = breadcrumbsFor('ADMIN', '/admin/users');
    expect(trail.at(-1)?.label).toBe('People');
  });

  it('leaves identifiers exactly as the record shows them', () => {
    // `rq_7f3a` is printed on the request itself, so mangling it into "Rq 7f3a"
    // would make the trail disagree with the page.
    const trail = breadcrumbsFor('MANAGER', '/requests/rq_7f3a');
    expect(trail.at(-1)?.label).toBe('rq_7f3a');
  });

  it('humanises ordinary segments that have no nav entry', () => {
    const trail = breadcrumbsFor('MANAGER', '/jobs/new-assignment');
    expect(trail.at(-1)?.label).toBe('New assignment');
  });

  it('returns nothing for the root, because a one-crumb trail is noise', () => {
    expect(breadcrumbsFor('CUSTOMER', '/')).toEqual([]);
  });
});
