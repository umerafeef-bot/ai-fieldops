'use client';

import type * as React from 'react';
import { Breadcrumbs } from './breadcrumbs';
import { MobileMenu } from './mobile-menu';
import { UserMenu } from './user-menu';
import { SyncStatusIndicator } from '@/components/domain/sync-status';
import { NotificationBell } from '@/components/domain/notification-bell';
import { ThemeToggle } from '@/components/theme-toggle';
import type { Viewer } from '@/lib/auth/viewer';

/**
 * Top bar.
 *
 * Sticky, 56px, and holds only orientation and account controls — page actions
 * belong to the page, next to what they act on. Sync state appears here on phones
 * because there is no sidebar footer to put it in, and is suppressed on desktop for
 * the same reason: one indicator, not two.
 */
export function Topbar({ viewer, pathname }: { viewer: Viewer; pathname: string }): React.JSX.Element {
  return (
    <header className="sticky top-0 z-20 flex h-topbar shrink-0 items-center gap-2 border-b border-border bg-background/85 px-2 backdrop-blur tablet:px-4">
      <MobileMenu viewer={viewer} pathname={pathname} />
      <Breadcrumbs viewer={viewer} pathname={pathname} className="flex-1" />
      <div className="ml-auto flex items-center gap-1 tablet:gap-2">
        <SyncStatusIndicator className="tablet:hidden" compact />
        <NotificationBell />
        <ThemeToggle />
        <UserMenu viewer={viewer} />
      </div>
    </header>
  );
}
