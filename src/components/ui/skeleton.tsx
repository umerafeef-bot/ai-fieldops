import * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * Loading placeholder.
 *
 * A left-to-right sheen rather than a pulse. Pulsing blocks read as broken content
 * at a glance; a single directional sweep reads as "arriving". `aria-hidden` keeps
 * the shape out of the accessibility tree — the region that contains it is what
 * announces the loading state.
 */
function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>): React.JSX.Element {
  return (
    <div
      aria-hidden="true"
      className={cn('relative overflow-hidden rounded bg-muted', className)}
      {...props}
    >
      <div className="absolute inset-0 -translate-x-full animate-shimmer bg-gradient-to-r from-transparent via-foreground/[0.06] to-transparent" />
    </div>
  );
}

export { Skeleton };
