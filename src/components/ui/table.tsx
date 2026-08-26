import * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * Data table primitives.
 *
 * This is the workhorse of the product, so the defaults favour density and
 * scannability: 36px rows, a sticky header, hairline row separators rather than
 * zebra striping, and no vertical rules. Numeric columns are right-aligned by the
 * caller with `numeric`, which also applies tabular figures so digits line up in
 * columns instead of dancing.
 *
 * `TableContainer` owns the horizontal scroll. Tables in an operations tool are
 * routinely wider than a laptop screen, and the alternative — squeezing columns
 * until nothing is readable — is worse than scrolling.
 */
const TableContainer = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  function TableContainer({ className, ...props }, ref) {
    return (
      <div
        ref={ref}
        className={cn('relative w-full overflow-x-auto rounded-lg border border-border', className)}
        {...props}
      />
    );
  },
);

const Table = React.forwardRef<HTMLTableElement, React.TableHTMLAttributes<HTMLTableElement>>(
  function Table({ className, ...props }, ref) {
    return <table ref={ref} className={cn('w-full caption-bottom text-sm', className)} {...props} />;
  },
);

const TableHeader = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(function TableHeader({ className, ...props }, ref) {
  return (
    <thead
      ref={ref}
      className={cn('sticky top-0 z-10 bg-muted/70 backdrop-blur-sm', className)}
      {...props}
    />
  );
});

const TableBody = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(function TableBody({ className, ...props }, ref) {
  return <tbody ref={ref} className={cn('[&_tr:last-child]:border-0', className)} {...props} />;
});

const TableFooter = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(function TableFooter({ className, ...props }, ref) {
  return (
    <tfoot
      ref={ref}
      className={cn('border-t border-border bg-muted/50 font-medium', className)}
      {...props}
    />
  );
});

const TableRow = React.forwardRef<
  HTMLTableRowElement,
  React.HTMLAttributes<HTMLTableRowElement> & { interactive?: boolean }
>(function TableRow({ className, interactive = false, ...props }, ref) {
  return (
    <tr
      ref={ref}
      className={cn(
        'border-b border-border transition-colors',
        'data-[state=selected]:bg-accent',
        interactive && 'cursor-pointer hover:bg-accent/60 focus-within:bg-accent/60',
        className,
      )}
      {...props}
    />
  );
});

const TableHead = React.forwardRef<
  HTMLTableCellElement,
  React.ThHTMLAttributes<HTMLTableCellElement> & { numeric?: boolean }
>(function TableHead({ className, numeric = false, ...props }, ref) {
  return (
    <th
      ref={ref}
      scope="col"
      className={cn(
        'h-9 whitespace-nowrap px-3 text-left align-middle',
        'text-2xs font-semibold uppercase tracking-wide text-muted-foreground',
        numeric && 'text-right',
        className,
      )}
      {...props}
    />
  );
});

const TableCell = React.forwardRef<
  HTMLTableCellElement,
  React.TdHTMLAttributes<HTMLTableCellElement> & { numeric?: boolean }
>(function TableCell({ className, numeric = false, ...props }, ref) {
  return (
    <td
      ref={ref}
      className={cn('h-9 px-3 align-middle', numeric && 'text-right tabular', className)}
      {...props}
    />
  );
});

const TableCaption = React.forwardRef<
  HTMLTableCaptionElement,
  React.HTMLAttributes<HTMLTableCaptionElement>
>(function TableCaption({ className, ...props }, ref) {
  return <caption ref={ref} className={cn('mt-3 text-xs text-muted-foreground', className)} {...props} />;
});

export {
  TableContainer,
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableRow,
  TableHead,
  TableCell,
  TableCaption,
};
