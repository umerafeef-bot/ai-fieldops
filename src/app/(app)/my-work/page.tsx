import { PageHeader } from '@/components/layout/page-header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { requireViewerCan } from '@/lib/auth/context';

export default async function MyWorkPage(): Promise<React.JSX.Element> {
  await requireViewerCan('job:accept');

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="My work" description="Jobs assigned to you." />
      <Card>
        <CardHeader>
          <CardTitle>Assigned jobs</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">Assigned jobs arrive on Day 3.</p>
        </CardContent>
      </Card>
    </div>
  );
}
