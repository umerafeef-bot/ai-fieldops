'use client';

import * as React from 'react';
import { ErrorState } from '@/components/feedback/error-state';

/**
 * Route-level error boundary.
 *
 * Next passes a `digest` for errors thrown on the server: the message itself is
 * withheld from the browser in production, and the digest is the key that ties what
 * the user sees to the full stack in the server log. Showing it is what makes the
 * error reportable.
 *
 * `reset()` re-renders the segment without a full page load, so a transient failure
 * costs one press rather than a reload and a lost scroll position.
 */
export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}): React.JSX.Element {
  return (
    <div className="flex flex-1 items-center justify-center p-4">
      <ErrorState
        title="This page did not load"
        description="The problem has been recorded. Try again, and if it keeps happening send the reference below to your administrator."
        requestId={error.digest}
        onRetry={reset}
        className="w-full max-w-md"
      />
    </div>
  );
}
