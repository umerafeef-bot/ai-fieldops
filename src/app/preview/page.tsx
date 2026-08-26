import { redirect } from 'next/navigation';

/**
 * `/preview` on its own is ambiguous — the harness is always a specific role — so it
 * sends you to the busiest one rather than answering with a 404 that reads like a
 * broken link.
 */
export default function PreviewIndex(): never {
  redirect('/preview/manager');
}
