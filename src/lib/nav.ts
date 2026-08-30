import type { UserRole } from '@prisma/client';
import {
  Bell,
  Building2,
  ClipboardList,
  Cpu,
  Gauge,
  Hammer,
  LayoutDashboard,
  ListOrdered,
  ScrollText,
  ShieldCheck,
  UserCog,
  Users,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { can, type Permission } from './rbac';

/**
 * Navigation.
 *
 * Every destination declares the permission that reveals it, so the sidebar is
 * derived from the same table the API authorises against. A route that appears for
 * a role that cannot use it is a navigation bug that turns into a support ticket;
 * deriving both from `rbac.ts` makes that impossible by construction.
 *
 * `visibleTo` narrows further where a permission is deliberately broad. An admin
 * holds `job:read`, but "My work" is a technician's own list and would be empty and
 * confusing in an admin's sidebar.
 *
 * Types only from `@prisma/client` — this module is imported by client components.
 */

export type NavItem = {
  readonly label: string;
  readonly href: string;
  readonly icon: LucideIcon;
  readonly permission: Permission;
  /** Restricts the item further than its permission does. */
  readonly visibleTo?: readonly UserRole[];
  /** Eligible for the mobile bottom bar, which holds at most four destinations. */
  readonly primary?: boolean;
  /** Short line used in the command palette and mobile menu. */
  readonly description?: string;
};

export type NavGroup = {
  readonly id: string;
  /** Null renders the group without a heading — used for the first, unlabelled group. */
  readonly label: string | null;
  readonly items: readonly NavItem[];
};

export const NAV_GROUPS: readonly NavGroup[] = [
  {
    id: 'work',
    label: null,
    items: [
      {
        label: 'Overview',
        href: '/dashboard',
        icon: LayoutDashboard,
        permission: 'request:read',
        primary: true,
        description: 'Today at a glance',
      },
      {
        label: 'Queue',
        href: '/dispatch',
        icon: ListOrdered,
        permission: 'queue:read',
        primary: true,
        description: 'Work waiting to be assigned, in dispatch order',
      },
      {
        label: 'My work',
        href: '/my-work',
        icon: Hammer,
        permission: 'job:accept',
        visibleTo: ['TECHNICIAN'],
        primary: true,
        description: 'Jobs assigned to you',
      },
      {
        label: 'Requests',
        href: '/requests',
        icon: ClipboardList,
        permission: 'request:read',
        primary: true,
        description: 'Everything customers have raised',
      },
      {
        label: 'Jobs',
        href: '/jobs',
        icon: Wrench,
        permission: 'job:read',
        visibleTo: ['ADMIN', 'MANAGER'],
        primary: true,
        description: 'Dispatched field work',
      },
    ],
  },
  {
    id: 'directory',
    label: 'Directory',
    items: [
      {
        label: 'Customers',
        href: '/customers',
        icon: Building2,
        permission: 'customer:read',
        visibleTo: ['ADMIN', 'MANAGER'],
        description: 'Sites, contacts and history',
      },
      {
        label: 'Technicians',
        href: '/technicians',
        icon: Users,
        permission: 'technician:read',
        description: 'Skills, availability and workload',
      },
    ],
  },
  {
    id: 'insight',
    label: 'Insight',
    items: [
      {
        label: 'Analytics',
        href: '/analytics',
        icon: Gauge,
        permission: 'analytics:read',
        description: 'Volumes, SLA performance and utilisation',
      },
      {
        label: 'Notifications',
        href: '/notifications',
        icon: Bell,
        permission: 'notification:read',
        primary: true,
        description: 'Everything addressed to you',
      },
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
    items: [
      {
        label: 'People',
        href: '/admin/users',
        icon: UserCog,
        permission: 'user:read',
        description: 'Accounts, roles and access',
      },
      {
        label: 'Security',
        href: '/admin/security',
        icon: ShieldCheck,
        permission: 'security:manage',
        description: 'Sessions, two-factor policy and sign-in rules',
      },
      {
        label: 'AI settings',
        href: '/admin/ai',
        icon: Cpu,
        permission: 'ai:configure',
        description: 'Analysis workflows and confidence thresholds',
      },
      {
        label: 'Audit log',
        href: '/admin/audit',
        icon: ScrollText,
        permission: 'audit:read',
        description: 'Who changed what, and when',
      },
    ],
  },
];

function isVisible(item: NavItem, role: UserRole): boolean {
  if (item.visibleTo && !item.visibleTo.includes(role)) return false;
  return can(role, item.permission);
}

/** Groups a role can see, with empty groups dropped. */
export function navGroupsFor(role: UserRole): readonly NavGroup[] {
  return NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => isVisible(item, role)),
  })).filter((group) => group.items.length > 0);
}

/** Flat list, in sidebar order. */
export function navItemsFor(role: UserRole): readonly NavItem[] {
  return navGroupsFor(role).flatMap((group) => group.items);
}

/**
 * The mobile bottom bar.
 *
 * Capped at four. A fifth destination makes each target narrower than a thumb, and
 * anything that does not fit is still reachable from the menu — so the cap forces a
 * decision about what a role does most, which is the right thing to be forced into.
 */
export const MOBILE_NAV_LIMIT = 4;

export function mobileNavItemsFor(role: UserRole): readonly NavItem[] {
  const items = navItemsFor(role)
    .filter((item) => item.primary === true)
    .slice(0, MOBILE_NAV_LIMIT);

  // Technicians are the mobile-first users: their own work list is the
  // primary screen and must appear first in the bottom bar.
  if (role === 'TECHNICIAN') {
    const myWork = items.find((item) => item.href === '/my-work');
    if (myWork && items[0]?.href !== '/my-work') {
      return [myWork, ...items.filter((item) => item.href !== '/my-work')];
    }
  }

  return items;
}

/**
 * Whether a nav item should be marked current.
 *
 * Prefix matching so `/requests/rq_123` keeps "Requests" highlighted, with an exact
 * check for `/` and a segment-boundary test so `/admin/users` never lights up
 * `/admin/usergroups`.
 */
export function isActivePath(itemHref: string, pathname: string): boolean {
  if (itemHref === pathname) return true;
  return pathname.startsWith(`${itemHref}/`);
}

/** Breadcrumb trail derived from the URL, using nav labels where one matches. */
export function breadcrumbsFor(
  role: UserRole,
  pathname: string,
): readonly { readonly label: string; readonly href: string }[] {
  const items = navItemsFor(role);
  const segments = pathname.split('/').filter(Boolean);

  return segments.map((segment, index) => {
    const href = `/${segments.slice(0, index + 1).join('/')}`;
    const match = items.find((item) => item.href === href);
    return { label: match?.label ?? humanise(segment), href };
  });
}

/**
 * Fallback label for a URL segment with no nav entry.
 *
 * Identifiers are left alone rather than mangled into prose: `rq_7f3a` is what the
 * user sees on the record itself, so that is what the trail should say.
 */
function humanise(segment: string): string {
  if (/^[a-z]{2,4}_[a-z0-9]+$/i.test(segment)) return segment;
  const spaced = segment.replace(/[-_]+/g, ' ');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}
