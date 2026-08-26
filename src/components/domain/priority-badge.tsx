import * as React from 'react';
import { PRIORITY_META, type PriorityValue } from '@/lib/domain/priority';
import { cn } from '@/lib/utils';

/**
 * Named priority.
 *
 * The label is always present — colour is reinforcement, never the message. Tinted
 * rather than filled so a row containing a priority, a status and an SLA warning
 * does not turn into three competing blocks of colour.
 */
const TINT: Readonly<Record<PriorityValue, string>> = {
  CRITICAL: 'border-priority-critical/30 bg-priority-critical/10 text-priority-critical',
  URGENT: 'border-priority-urgent/30 bg-priority-urgent/10 text-priority-urgent',
  HIGH: 'border-priority-high/30 bg-priority-high/10 text-priority-high',
  NORMAL: 'border-priority-normal/30 bg-priority-normal/10 text-priority-normal',
  LOW: 'border-priority-low/30 bg-priority-low/10 text-priority-low',
};

const DOT: Readonly<Record<PriorityValue, string>> = {
  CRITICAL: 'bg-priority-critical',
  URGENT: 'bg-priority-urgent',
  HIGH: 'bg-priority-high',
  NORMAL: 'bg-priority-normal',
  LOW: 'bg-priority-low',
};

export type PriorityBadgeProps = Omit<React.HTMLAttributes<HTMLSpanElement>, 'children'> & {
  priority: PriorityValue;
  /** Hides the label, leaving the dot. Only for space-critical cells — the row must name the priority elsewhere. */
  compact?: boolean;
};

export function PriorityBadge({
  priority,
  compact = false,
  className,
  ...props
}: PriorityBadgeProps): React.JSX.Element {
  const { label } = PRIORITY_META[priority];

  if (compact) {
    return (
      <span
        className={cn('inline-flex items-center gap-1.5', className)}
        title={label}
        data-priority={priority}
        {...props}
      >
        <span className={cn('size-1.5 rounded-full', DOT[priority])} aria-hidden="true" />
        <span className="sr-only">{label}</span>
      </span>
    );
  }

  return (
    <span
      data-priority={priority}
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded border px-1.5 py-0.5',
        'text-2xs font-semibold uppercase leading-none tracking-wide',
        TINT[priority],
        className,
      )}
      {...props}
    >
      <span className={cn('size-1.5 rounded-full', DOT[priority])} aria-hidden="true" />
      {label}
    </span>
  );
}
