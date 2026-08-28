import { PageHeader } from '@/components/layout/page-header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { requireViewerCan } from '@/lib/auth/context';
import { prisma } from '@/lib/db';
import { getQueueSnapshot, peekNextWaiting, assignNextWaiting } from '@/lib/queue/service';

export default async function DispatchPage(): Promise<React.JSX.Element> {
  const viewer = await requireViewerCan('queue:read');
  const snapshot = await getQueueSnapshot(viewer.organizationId);
  const next = await peekNextWaiting(viewer.organizationId);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Dispatch queue" description="Priority-ordered work waiting for assignment." />
      <div className="grid gap-4 mobile:grid-cols-2 laptop:grid-cols-4">
        <Metric label="Waiting" value={String(snapshot.waiting)} />
        <Metric label="Reserved" value={String(snapshot.reserved)} />
        <Metric label="Assigned" value={String(snapshot.assigned)} />
        <Metric label="Dismissed" value={String(snapshot.dismissed)} />
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Next in queue</CardTitle>
        </CardHeader>
        <CardContent>
          {next ? (
            <p className="text-sm">Queue item {next.id} — service request {next.serviceRequestId}</p>
          ) : (
            <p className="text-sm text-muted-foreground">The queue is empty.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }): React.JSX.Element {
  return (
    <Card>
      <CardContent className="flex flex-col gap-1 p-4">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
        <p className="tabular text-2xl font-semibold leading-none tracking-tight">{value}</p>
      </CardContent>
    </Card>
  );
}
