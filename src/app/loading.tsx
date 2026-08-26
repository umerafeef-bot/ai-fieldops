import { MetricRowSkeleton, TableSkeleton } from '@/components/feedback/loading-skeletons';

/**
 * Default route loading state.
 *
 * Shaped like the most common page in the product — a row of figures above a table —
 * so navigation does not flash a blank screen and the layout does not jump when the
 * real content arrives. Pages with a different shape provide their own `loading.tsx`.
 */
export default function Loading(): React.JSX.Element {
  return (
    <div className="flex flex-col gap-6 p-4 tablet:p-6">
      <MetricRowSkeleton />
      <TableSkeleton />
    </div>
  );
}
