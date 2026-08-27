import { PageHeader } from '@/components/layout/page-header';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { requireViewerCan } from '@/lib/auth/context';
import { ROLE_META } from '@/lib/rbac';

export default async function DashboardPage(): Promise<React.JSX.Element> {
  const viewer = await requireViewerCan('analytics:read');
  const roleMeta = ROLE_META[viewer.role];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={`Welcome, ${viewer.name.split(' ')[0]}`}
        description={`${roleMeta.label} — ${viewer.organizationName}`}
      />
      <div className="grid gap-4 mobile:grid-cols-2 laptop:grid-cols-4">
        <Metric label="Open requests" value="—" hint="Awaiting queue population" />
        <Metric label="Active jobs" value="—" hint="Awaiting queue population" />
        <Metric label="Pending review" value="—" hint="Awaiting queue population" />
        <Metric label="Completed today" value="—" hint="Awaiting queue population" />
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Overview</CardTitle>
          <CardDescription>Queue and analytics will appear here on Day 3 and Day 6.</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">Signed in as {viewer.email}</p>
        </CardContent>
      </Card>
    </div>
  );
}

function Metric({ label, value, hint }: { label: string; value: string; hint: string }): React.JSX.Element {
  return (
    <Card>
      <CardContent className="flex flex-col gap-1 p-4">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
        <p className="tabular text-2xl font-semibold leading-none tracking-tight">{value}</p>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </CardContent>
    </Card>
  );
}
