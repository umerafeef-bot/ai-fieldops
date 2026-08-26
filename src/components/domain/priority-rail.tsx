import * as React from 'react';
import { PRIORITY_META, type PriorityValue } from '@/lib/domain/priority';
import { cn } from '@/lib/utils';

/**
 * The priority rail.
 *
 * Four stacked segments filled from the top, like a signal meter turned on its
 * side: CRITICAL fills all four, URGENT three, HIGH two, NORMAL one, and LOW a
 * single hollow segment. Colour moves with it, but the *length* is the primary
 * signal, which is what makes a queue readable at a glance and readable at all to
 * someone who cannot separate red from amber.
 *
 * Scanning a list of two hundred rows, the left edge alone tells you where the work
 * is. That is the reason this exists rather than a coloured dot.
 *
 * Purely decorative and hidden from assistive technology: every row that carries a
 * rail also carries a PriorityBadge or a text column with the priority named. If
 * you find yourself using the rail alone, the row is missing information.
 */

const SEGMENT_COUNT = 4;

/**
 * Tailwind classes must appear as literals for the compiler to find them, so the
 * mapping is a static record rather than an interpolated class name.
 */
const FILL: Readonly<Record<PriorityValue, string>> = {
  CRITICAL: 'bg-priority-critical',
  URGENT: 'bg-priority-urgent',
  HIGH: 'bg-priority-high',
  NORMAL: 'bg-priority-normal',
  LOW: 'bg-priority-low',
};

const OUTLINE: Readonly<Record<PriorityValue, string>> = {
  CRITICAL: 'border-priority-critical',
  URGENT: 'border-priority-urgent',
  HIGH: 'border-priority-high',
  NORMAL: 'border-priority-normal',
  LOW: 'border-priority-low',
};

export type PriorityRailProps = Omit<React.HTMLAttributes<HTMLSpanElement>, 'children'> & {
  priority: PriorityValue;
  orientation?: 'vertical' | 'horizontal';
};

export function PriorityRail({
  priority,
  orientation = 'vertical',
  className,
  ...props
}: PriorityRailProps): React.JSX.Element {
  const filled = PRIORITY_META[priority].barWeight;
  // LOW and NORMAL are both one segment; LOW is drawn hollow so the lowest band is
  // visibly the absence of urgency rather than a small amount of it.
  const hollow = priority === 'LOW';

  return (
    <span
      aria-hidden="true"
      data-priority={priority}
      className={cn(
        'flex shrink-0 gap-px overflow-hidden rounded-full',
        orientation === 'vertical' ? 'h-full min-h-4 w-1 flex-col' : 'h-1 w-full',
        className,
      )}
      {...props}
    >
      {Array.from({ length: SEGMENT_COUNT }, (_, index) => {
        const isFilled = index < filled;
        return (
          <span
            key={index}
            className={cn(
              'flex-1',
              isFilled
                ? hollow
                  ? cn('border bg-transparent', OUTLINE[priority])
                  : FILL[priority]
                : 'bg-border/60',
            )}
          />
        );
      })}
    </span>
  );
}
