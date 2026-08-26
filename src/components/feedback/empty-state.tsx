import type * as React from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Empty state.
 *
 * An empty screen is an instruction, not an apology. Each one names what would be
 * here, says why it is not, and offers the action that changes that. No shrugging
 * illustrations and no "Nothing to see here".
 *
 * The distinction that matters: "no records exist yet" and "your filters matched
 * nothing" are different situations with different fixes, so they are different
 * states with different copy — never one generic message.
 */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
  compact = false,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
  /** For inside a card or table body, where a full-height block would look broken. */
  compact?: boolean;
}): React.JSX.Element {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border text-center',
        compact ? 'p-6' : 'p-10',
        className,
      )}
    >
      {Icon ? (
        <span className="flex size-9 items-center justify-center rounded-full bg-muted">
          <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
        </span>
      ) : null}
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium">{title}</p>
        {description ? (
          <p className="mx-auto max-w-sm text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {action ? <div className="mt-1 flex flex-wrap items-center justify-center gap-2">{action}</div> : null}
    </div>
  );
}
