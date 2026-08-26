import type * as React from 'react';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

/**
 * Loading placeholders shaped like the content they replace.
 *
 * A skeleton that matches the final layout stops the page jumping when data lands.
 * A generic grey box does not, and the jump is what makes an app feel unfinished.
 *
 * Each takes an explicit row or item count so the caller can match the page size it
 * is about to render.
 */
export function TableSkeleton({
  rows = 8,
  columns = 5,
  className,
}: {
  rows?: number;
  columns?: number;
  className?: string;
}): React.JSX.Element {
  return (
    <div
      role="status"
      aria-label="Loading results"
      className={cn('overflow-hidden rounded-lg border border-border', className)}
    >
      <div className="flex h-9 items-center gap-3 border-b border-border bg-muted/70 px-3">
        {Array.from({ length: columns }, (_, index) => (
          <Skeleton key={index} className="h-2.5 flex-1" />
        ))}
      </div>
      {Array.from({ length: rows }, (_, rowIndex) => (
        <div key={rowIndex} className="flex h-9 items-center gap-3 border-b border-border px-3 last:border-0">
          {Array.from({ length: columns }, (_, columnIndex) => (
            <Skeleton
              key={columnIndex}
              className={cn('h-2.5 flex-1', columnIndex === 0 && 'max-w-[8rem]')}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

export function MetricCardSkeleton({ className }: { className?: string }): React.JSX.Element {
  return (
    <Card className={className}>
      <CardHeader className="pb-2">
        <Skeleton className="h-2.5 w-24" />
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        <Skeleton className="h-6 w-16" />
        <Skeleton className="h-2 w-32" />
      </CardContent>
    </Card>
  );
}

export function MetricRowSkeleton({ count = 4 }: { count?: number }): React.JSX.Element {
  return (
    <div
      role="status"
      aria-label="Loading figures"
      className="grid grid-cols-2 gap-3 laptop:grid-cols-4 tablet:gap-4"
    >
      {Array.from({ length: count }, (_, index) => (
        <MetricCardSkeleton key={index} />
      ))}
    </div>
  );
}

/** Stand-in for a queue or job list on a phone. */
export function ListSkeleton({ items = 6 }: { items?: number }): React.JSX.Element {
  return (
    <div role="status" aria-label="Loading list" className="flex flex-col gap-2">
      {Array.from({ length: items }, (_, index) => (
        <div key={index} className="flex items-start gap-3 rounded-lg border border-border p-3">
          <Skeleton className="h-10 w-1 rounded-full" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton className="h-3 w-2/3" />
            <Skeleton className="h-2.5 w-1/3" />
          </div>
          <Skeleton className="h-4 w-16" />
        </div>
      ))}
    </div>
  );
}
