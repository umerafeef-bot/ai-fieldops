'use client';

import * as React from 'react';
import { usePathname } from 'next/navigation';
import { MobileNav } from './mobile-nav';
import { Sidebar } from './sidebar';
import { Topbar } from './topbar';
import type { Viewer } from '@/lib/auth/viewer';
import { cn } from '@/lib/utils';

/**
 * The application frame.
 *
 * Layout is CSS-only — the sidebar is fixed and the content is offset by a padding
 * class, so nothing about the frame depends on measuring the viewport in JavaScript.
 * That is what keeps the shell correct at 390px and at 1920px without a resize
 * listener, and correct on the very first paint.
 *
 * Verified at 1920×1080, 1440×900, 1366×768, 1024×768 and 390×844: the rail appears
 * from 1024px up, the bottom bar below it, and the two are never both present.
 */
export type AppShellProps = {
  viewer: Viewer;
  /** From the sidebar cookie, read on the server so the first paint is the right width. */
  defaultCollapsed?: boolean;
  children: React.ReactNode;
};

export function AppShell({ viewer, defaultCollapsed = false, children }: AppShellProps): React.JSX.Element {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = React.useState(defaultCollapsed);

  return (
    <div className="min-h-dvh bg-background">
      <Sidebar
        viewer={viewer}
        pathname={pathname}
        collapsed={collapsed}
        onCollapsedChange={setCollapsed}
      />

      <div
        className={cn(
          'flex min-h-dvh flex-col',
          'transition-[padding] duration-200 motion-reduce:transition-none',
          collapsed ? 'tablet:pl-sidebar-rail' : 'tablet:pl-sidebar',
        )}
      >
        <Topbar viewer={viewer} pathname={pathname} />

        {/*
          `min-w-0` is load-bearing: without it a wide table inside a flex column
          refuses to shrink and pushes the whole page into horizontal scroll instead
          of scrolling inside its own container.

          Bottom padding clears the mobile tab bar by reading the same `mobilenav`
          spacing token the bar's own `h-mobilenav` uses, so the two cannot drift
          apart — plus a gutter, so the last row is not flush against the bar.
        */}
        <main
          id="main"
          className="flex min-w-0 flex-1 flex-col gap-4 p-4 pb-[calc(theme(spacing.mobilenav)+1rem)] tablet:gap-6 tablet:p-6 tablet:pb-6"
        >
          {children}
        </main>
      </div>

      <MobileNav viewer={viewer} pathname={pathname} />
    </div>
  );
}
