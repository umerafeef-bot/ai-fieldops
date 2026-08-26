import { cn } from '@/lib/utils';

/**
 * The product mark: a dispatch queue drawn as three descending bars.
 *
 * The same idea as the priority rail — length carries the meaning — so the logo and
 * the most important control in the product say the same thing in the same language.
 * No gradient, no rounded square with a letter in it.
 *
 * Kept in its own server-safe module because both the sidebar (a client component)
 * and the entry page (a server component) draw it, and the mark is not worth shipping
 * a client boundary for.
 */
export function QueueMark({ className }: { className?: string }): React.JSX.Element {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex size-7 shrink-0 flex-col items-start justify-center gap-[3px] rounded bg-primary px-1.5',
        className,
      )}
    >
      <span className="h-[3px] w-full rounded-full bg-primary-foreground" />
      <span className="h-[3px] w-2/3 rounded-full bg-primary-foreground/80" />
      <span className="h-[3px] w-1/3 rounded-full bg-primary-foreground/60" />
    </span>
  );
}
