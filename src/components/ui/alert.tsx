import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { AlertTriangle, CircleAlert, Info, WifiOff } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Inline message attached to a region of the page.
 *
 * Distinct from a toast: an alert stays until the condition changes, so it is the
 * right choice for standing states ("working offline", "this job was reassigned")
 * where a message that disappears after four seconds would be worse than none.
 */
const alertVariants = cva(
  'relative flex w-full gap-3 rounded-md border p-3 text-sm [&_svg]:mt-px [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        info: 'border-primary/25 bg-primary/[0.06] text-foreground [&_svg]:text-primary',
        warning: 'border-warning/30 bg-warning/[0.08] text-foreground [&_svg]:text-warning',
        danger: 'border-destructive/25 bg-destructive/[0.06] text-foreground [&_svg]:text-destructive',
        offline: 'border-border bg-muted text-foreground [&_svg]:text-muted-foreground',
      },
    },
    defaultVariants: { variant: 'info' },
  },
);

const DEFAULT_ICONS = {
  info: Info,
  warning: AlertTriangle,
  danger: CircleAlert,
  offline: WifiOff,
} as const;

export type AlertProps = React.HTMLAttributes<HTMLDivElement> &
  VariantProps<typeof alertVariants> & {
    /** Pass `null` to suppress the icon entirely. */
    icon?: React.ReactNode;
  };

function Alert({ className, variant = 'info', icon, children, ...props }: AlertProps): React.JSX.Element {
  const Fallback = DEFAULT_ICONS[variant ?? 'info'];

  return (
    <div
      // `alert` interrupts a screen reader; reserve it for the two variants that
      // report a problem, and let informational messages be read in turn.
      role={variant === 'danger' || variant === 'warning' ? 'alert' : 'status'}
      className={cn(alertVariants({ variant }), className)}
      {...props}
    >
      {icon === undefined ? <Fallback aria-hidden="true" /> : icon}
      <div className="flex min-w-0 flex-col gap-1">{children}</div>
    </div>
  );
}

function AlertTitle({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>): React.JSX.Element {
  return <p className={cn('font-medium leading-tight', className)} {...props} />;
}

function AlertDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>): React.JSX.Element {
  return <p className={cn('text-muted-foreground', className)} {...props} />;
}

export { Alert, AlertTitle, AlertDescription, alertVariants };
