'use client';

import * as React from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { breadcrumbsFor } from '@/lib/nav';
import type { Viewer } from '@/lib/auth/viewer';
import { cn } from '@/lib/utils';

/**
 * Trail derived from the URL.
 *
 * The last entry is not a link and is marked as the current page. Middle entries
 * collapse away below the laptop breakpoint rather than wrapping onto a second
 * line, which would push the whole page down.
 */
export function Breadcrumbs({
  viewer,
  pathname,
  className,
}: {
  viewer: Viewer;
  pathname: string;
  className?: string;
}): React.JSX.Element | null {
  const trail = React.useMemo(() => breadcrumbsFor(viewer.role, pathname), [viewer.role, pathname]);

  if (trail.length === 0) return null;

  return (
    <nav aria-label="Breadcrumb" className={cn('min-w-0', className)}>
      <ol className="flex min-w-0 items-center gap-1 text-sm">
        {trail.map((crumb, index) => {
          const isLast = index === trail.length - 1;
          const isMiddle = !isLast && index > 0;

          return (
            <li
              key={crumb.href}
              className={cn('flex min-w-0 items-center gap-1', isMiddle && 'hidden laptop:flex')}
            >
              {index > 0 ? (
                <ChevronRight className="size-3.5 shrink-0 text-muted-foreground/60" aria-hidden="true" />
              ) : null}
              {isLast ? (
                <span aria-current="page" className="truncate font-medium text-foreground">
                  {crumb.label}
                </span>
              ) : (
                <Link
                  href={crumb.href}
                  className="truncate text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {crumb.label}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
