import * as React from 'react';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import type { StatusMeta } from '@/lib/domain/status';

/**
 * Renders one of the lifecycle enums.
 *
 * Takes resolved metadata rather than an enum value so a single component serves
 * requests, jobs, queue items and technician availability without a union of four
 * unrelated enums and a switch to tell them apart. Callers pass
 * `SERVICE_REQUEST_STATUS_META[status]` and so on.
 */
export type StatusBadgeProps = Omit<BadgeProps, 'variant' | 'children'> & {
  meta: StatusMeta;
  /** Adds the state's meaning as a native tooltip. Off by default to avoid noise in dense tables. */
  describe?: boolean;
};

export function StatusBadge({ meta, describe = false, ...props }: StatusBadgeProps): React.JSX.Element {
  return (
    <Badge variant={meta.tone} title={describe ? meta.description : undefined} {...props}>
      {meta.label}
    </Badge>
  );
}
