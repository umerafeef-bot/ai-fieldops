import { PageHeader } from '@/components/layout/page-header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { requireViewerCan } from '@/lib/auth/context';

export default async function DispatchPage(): Promise<React.JSX.Element> {
  await requireViewerCan('queue:read');

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Dispatch queue" description="Priority-ordered work waiting for assignment." />
      <Card>
        <CardHeader>
          <CardTitle>Queue</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">The dispatch queue arrives on Day 3.</p>
        </CardContent>
      </Card>
    </div>
  );
}
