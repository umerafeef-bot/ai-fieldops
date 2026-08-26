'use client';

import * as React from 'react';
import * as LabelPrimitive from '@radix-ui/react-label';
import { cn } from '@/lib/utils';

/**
 * Field label. `optional` is offered rather than `required` on purpose: in this
 * product most fields are required, so marking the exception is quieter and the
 * asterisk convention — which screen readers announce as "star" — is avoided.
 */
const Label = React.forwardRef<
  React.ElementRef<typeof LabelPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof LabelPrimitive.Root> & { optional?: boolean }
>(function Label({ className, optional = false, children, ...props }, ref) {
  return (
    <LabelPrimitive.Root
      ref={ref}
      className={cn(
        'flex items-center gap-1.5 text-sm font-medium leading-none text-foreground',
        'peer-disabled:cursor-not-allowed peer-disabled:opacity-70',
        className,
      )}
      {...props}
    >
      {children}
      {optional ? <span className="text-xs font-normal text-muted-foreground">Optional</span> : null}
    </LabelPrimitive.Root>
  );
});

export { Label };
