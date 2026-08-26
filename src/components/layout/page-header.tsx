import type * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * Standard page heading.
 *
 * One `h1` per page, an optional line of context under it, and actions on the right
 * that wrap underneath on a phone rather than shrinking to unreadable widths.
 * Consistent placement means a user learns once where the primary action lives.
 */
export function PageHeader({
  title,
  description,
  actions,
  className,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  className?: string;
}): React.JSX.Element {
  return (
    <div className={cn('flex flex-col gap-3 tablet:flex-row tablet:items-start tablet:justify-between', className)}>
      <div className="flex min-w-0 flex-col gap-1">
        <h1 className="text-xl font-semibold tracking-tight tablet:text-2xl">{title}</h1>
        {description ? (
          <p className="max-w-prose text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
