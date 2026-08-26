'use client';

import type * as React from 'react';
import { RotateCcw, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/**
 * Failure state for a region of the page.
 *
 * Three rules, all learned the hard way.
 *
 * It does not apologise. "Sorry, something went wrong" costs the reader a line and
 * tells them nothing; what they need is what failed and what to do next.
 *
 * It offers a retry, because most failures here are a dropped connection and the fix
 * is one press.
 *
 * It shows the request id when there is one. That single string is the difference
 * between a support conversation that takes two minutes and one that takes a day.
 */
export function ErrorState({
  title = 'This did not load',
  description,
  requestId,
  onRetry,
  className,
  compact = false,
}: {
  title?: string;
  description?: string;
  requestId?: string;
  onRetry?: () => void;
  className?: string;
  compact?: boolean;
}): React.JSX.Element {
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-center justify-center gap-3 rounded-lg border border-destructive/25 bg-destructive/[0.04] text-center',
        compact ? 'p-6' : 'p-10',
        className,
      )}
    >
      <span className="flex size-9 items-center justify-center rounded-full bg-destructive/10">
        <TriangleAlert className="size-4 text-destructive" aria-hidden="true" />
      </span>
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium">{title}</p>
        {description ? (
          <p className="mx-auto max-w-sm text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {onRetry ? (
        <Button variant="outline" size="sm" onClick={onRetry}>
          <RotateCcw />
          Try again
        </Button>
      ) : null}
      {requestId ? (
        <p className="font-mono text-2xs text-muted-foreground">
          Reference {requestId}
        </p>
      ) : null}
    </div>
  );
}
