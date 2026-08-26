import Link from 'next/link';
import { FileQuestion } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * 404.
 *
 * Deliberately says "or you may not have access to it". Records that belong to
 * another organisation return 404 rather than 403 — a 403 would confirm the record
 * exists, which is an enumeration oracle — so this page has to account for both
 * cases honestly without revealing which one applies.
 */
export default function NotFound(): React.JSX.Element {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 p-6 text-center">
      <span className="flex size-11 items-center justify-center rounded-full bg-muted">
        <FileQuestion className="size-5 text-muted-foreground" aria-hidden="true" />
      </span>
      <div className="flex flex-col gap-2">
        <h1 className="text-xl font-semibold tracking-tight">This page does not exist</h1>
        <p className="max-w-md text-sm text-muted-foreground">
          The link may be out of date, or you may not have access to it. Check the address, or go back
          and pick the record from a list.
        </p>
      </div>
      <Button asChild variant="outline">
        <Link href="/">Back to the start</Link>
      </Button>
    </main>
  );
}
