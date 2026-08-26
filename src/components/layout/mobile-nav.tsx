'use client';

import * as React from 'react';
import Link from 'next/link';
import { isActivePath, mobileNavItemsFor } from '@/lib/nav';
import type { Viewer } from '@/lib/auth/viewer';
import { cn } from '@/lib/utils';

/**
 * Bottom tab bar, below the tablet breakpoint only.
 *
 * A technician holds the phone one-handed with gloves on, so targets are the full
 * height of the 64px bar and share the width equally. The safe-area inset matters:
 * without it the tabs sit under the iPhone home indicator and the bottom row of the
 * app becomes untappable.
 *
 * Only the role's primary destinations appear here; everything else is in the menu.
 */
export function MobileNav({ viewer, pathname }: { viewer: Viewer; pathname: string }): React.JSX.Element | null {
  const items = React.useMemo(() => mobileNavItemsFor(viewer.role), [viewer.role]);

  if (items.length === 0) return null;

  return (
    <nav
      aria-label="Main"
      className={cn(
        'fixed inset-x-0 bottom-0 z-30 flex h-mobilenav items-stretch border-t border-border bg-card tablet:hidden',
        'pb-[env(safe-area-inset-bottom)]',
      )}
    >
      {items.map((item) => {
        const active = isActivePath(item.href, pathname);
        const { icon: Icon, label, href } = item;

        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'relative flex flex-1 flex-col items-center justify-center gap-1 text-2xs font-medium transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
              active ? 'text-primary' : 'text-muted-foreground',
            )}
          >
            {/* A filled bar above the active tab, so the current section is legible
                in bright sunlight where colour contrast alone is not. */}
            <span
              aria-hidden="true"
              className={cn('absolute top-0 h-0.5 w-10 rounded-full', active ? 'bg-primary' : 'bg-transparent')}
            />
            <Icon className="size-5" />
            <span className="max-w-full truncate px-1">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
