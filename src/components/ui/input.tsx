import * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * Text input.
 *
 * `invalid` sets `aria-invalid` alongside the border colour, so the error state is
 * carried by more than a red outline. Height matches `Button size="default"` so
 * inline field-plus-button rows line up without per-instance adjustment.
 */
export type InputProps = React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean };

const Input = React.forwardRef<HTMLInputElement, InputProps>(function Input(
  { className, type = 'text', invalid = false, ...props },
  ref,
) {
  return (
    <input
      ref={ref}
      type={type}
      aria-invalid={invalid || undefined}
      className={cn(
        'flex h-9 w-full rounded-md border border-input bg-card px-3 py-1.5 text-sm shadow-xs',
        'transition-[border-color,box-shadow] duration-150',
        'placeholder:text-muted-foreground/70',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background',
        'disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-70',
        // 16px on mobile: anything smaller makes iOS Safari zoom the viewport on
        // focus, which throws a technician out of the layout mid-task.
        'max-tablet:h-11 max-tablet:text-base',
        'file:mr-3 file:border-0 file:bg-transparent file:text-sm file:font-medium',
        invalid && 'border-destructive focus-visible:ring-destructive',
        className,
      )}
      {...props}
    />
  );
});

export { Input };
