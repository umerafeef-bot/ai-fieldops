import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/layout/page-header';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import {
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { PriorityBadge } from '@/components/domain/priority-badge';
import { PriorityRail } from '@/components/domain/priority-rail';
import { StatusBadge } from '@/components/domain/status-badge';
import { InteractiveGallery } from '@/components/preview/interactive-gallery';
import { ListSkeleton, MetricRowSkeleton } from '@/components/feedback/loading-skeletons';
import { PRIORITY_META, PRIORITY_ORDER, DEFAULT_SLA_MINUTES } from '@/lib/domain/priority';
import {
  JOB_STATUS_META,
  QUEUE_ITEM_STATE_META,
  SERVICE_REQUEST_STATUS_META,
  TECHNICIAN_AVAILABILITY_META,
  type StatusMeta,
} from '@/lib/domain/status';
import { PREVIEW_QUEUE, PREVIEW_VIEWERS, formatWaiting, isPreviewRole } from '@/lib/preview/fixtures';
import { ROLE_META, permissionsFor, scopeForRole } from '@/lib/rbac';

/**
 * The design-system reference, rendered inside the real shell.
 *
 * It is one long page on purpose. Tabs would hide half of it, and the thing this page
 * exists to answer is whether the whole interface holds together at 390px, 1024px,
 * 1366px, 1440px and 1920px — which you cannot check on surfaces you have to click to
 * reveal.
 */

function Metric({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint: string;
}): React.JSX.Element {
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

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-semibold tracking-tight">{title}</h2>
        <p className="max-w-2xl text-sm text-muted-foreground">{description}</p>
      </div>
      {children}
    </section>
  );
}

function StatusRow({
  heading,
  meta,
}: {
  heading: string;
  meta: Readonly<Record<string, StatusMeta>>;
}): React.JSX.Element {
  return (
    <div className="flex flex-col gap-2 border-t border-border py-3 first:border-t-0 first:pt-0 laptop:flex-row laptop:gap-6">
      <p className="shrink-0 text-sm font-medium laptop:w-40">{heading}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        {Object.values(meta).map((entry) => (
          <StatusBadge key={entry.label} meta={entry} />
        ))}
      </div>
    </div>
  );
}

export default function PreviewPage({ params }: { params: { role: string } }): React.JSX.Element {
  if (!isPreviewRole(params.role)) notFound();

  const viewer = PREVIEW_VIEWERS[params.role];
  const roleMeta = ROLE_META[viewer.role];
  const permissionCount = permissionsFor(viewer.role).length;
  const scope = scopeForRole(viewer.role);

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title={`${roleMeta.label} view`}
        description={roleMeta.description}
        actions={
          <>
            <Button variant="outline" size="sm">
              Export
            </Button>
            <Button size="sm">New request</Button>
          </>
        }
      />

      <Section
        title="What this role can reach"
        description="Navigation is generated from the same permission table the API authorises against, so a link cannot exist for something the server would refuse. The sidebar to the left is the output of that table for this role — switch roles above and watch it change."
      >
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-lg border border-border bg-card p-4 text-sm">
          <span className="flex items-baseline gap-2">
            <span className="text-muted-foreground">Permissions granted</span>
            <span className="tabular font-medium">{permissionCount}</span>
          </span>
          <span className="flex items-baseline gap-2">
            <span className="text-muted-foreground">Rows visible</span>
            <Badge variant="info">{scope}</Badge>
          </span>
          <span className="flex items-baseline gap-2">
            <span className="text-muted-foreground">Signed in as</span>
            <span className="font-medium">{viewer.name}</span>
          </span>
        </div>
      </Section>

      <Section
        title="Figures"
        description="Four numbers, each answering a question a dispatcher actually asks. No sparkline behind a single value, no percentage without a denominator."
      >
        <div className="grid gap-3 mobile:grid-cols-2 laptop:grid-cols-4">
          <Metric label="Open requests" value="34" hint="6 raised in the last hour" />
          <Metric label="Unassigned" value="11" hint="2 above normal priority" />
          <Metric label="At risk of breach" value="3" hint="Soonest in 24 minutes" />
          <Metric label="Completed today" value="18" hint="Median 2h 41m on site" />
        </div>
      </Section>

      <Section
        title="Dispatch queue"
        description="Ordered by priority, then by arrival within a priority — which is why the row that has waited three hours sits below one that arrived seven minutes ago. The rail on the left encodes priority as length as well as colour, so it survives greyscale printing and colour-vision deficiency."
      >
        <TableContainer>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-8">
                  <span className="sr-only">Priority</span>
                </TableHead>
                <TableHead className="w-24">Reference</TableHead>
                <TableHead>Request</TableHead>
                <TableHead className="w-40">Priority</TableHead>
                <TableHead className="w-44">Status</TableHead>
                <TableHead className="w-28" numeric>
                  Waiting
                </TableHead>
                <TableHead className="w-40">Technician</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {PREVIEW_QUEUE.map((row) => (
                <TableRow key={row.reference}>
                  <TableCell>
                    <PriorityRail priority={row.priority} className="h-5" />
                  </TableCell>
                  <TableCell className="font-mono text-xs">{row.reference}</TableCell>
                  <TableCell>
                    <span className="block font-medium">{row.title}</span>
                    <span className="block text-xs text-muted-foreground">
                      {row.customer} · {row.site}
                    </span>
                  </TableCell>
                  <TableCell>
                    <PriorityBadge priority={row.priority} />
                  </TableCell>
                  <TableCell>
                    <StatusBadge meta={SERVICE_REQUEST_STATUS_META[row.status]} />
                  </TableCell>
                  <TableCell numeric>{formatWaiting(row.waitingMinutes)}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {row.technician ?? 'Not assigned'}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      </Section>

      <Section
        title="Priority scale"
        description="Five levels, each with a written rule for when to choose it. A customer picking their own priority without guidance picks Critical every time, so the description is part of the control, not documentation."
      >
        <TableContainer>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-8">
                  <span className="sr-only">Rail</span>
                </TableHead>
                <TableHead className="w-36">Level</TableHead>
                <TableHead>When to choose it</TableHead>
                <TableHead className="w-28" numeric>
                  Respond
                </TableHead>
                <TableHead className="w-28" numeric>
                  Resolve
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {PRIORITY_ORDER.map((priority) => (
                <TableRow key={priority}>
                  <TableCell>
                    <PriorityRail priority={priority} className="h-5" />
                  </TableCell>
                  <TableCell>
                    <PriorityBadge priority={priority} />
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {PRIORITY_META[priority].description}
                  </TableCell>
                  <TableCell numeric>
                    {formatWaiting(DEFAULT_SLA_MINUTES[priority].respondWithin)}
                  </TableCell>
                  <TableCell numeric>
                    {formatWaiting(DEFAULT_SLA_MINUTES[priority].resolveWithin)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      </Section>

      <Section
        title="Status vocabulary"
        description="Every status is written for the person reading it rather than the developer who named the column: a request is “Reviewed”, not “TRIAGED”, and a job that failed “Could not complete”. One word per state, used identically everywhere."
      >
        <div className="rounded-lg border border-border bg-card p-4">
          <StatusRow heading="Service request" meta={SERVICE_REQUEST_STATUS_META} />
          <StatusRow heading="Job" meta={JOB_STATUS_META} />
          <StatusRow heading="Queue item" meta={QUEUE_ITEM_STATE_META} />
          <StatusRow heading="Technician" meta={TECHNICIAN_AVAILABILITY_META} />
        </div>
      </Section>

      <Section
        title="Controls and states"
        description="The pieces every screen is assembled from. Buttons are 36px by default because dense operations screens fill with controls; technician screens use the 44px touch size instead."
      >
        <InteractiveGallery />
      </Section>

      <Section
        title="Loading"
        description="Skeletons are shaped like the content they replace, so the page does not jump when data arrives. A centred spinner would be less work and more disorienting."
      >
        <div className="flex flex-col gap-4">
          <MetricRowSkeleton />
          <div className="rounded-lg border border-border bg-card p-4">
            <ListSkeleton items={4} />
          </div>
        </div>
      </Section>

      <Separator />

      <p className="pb-2 text-xs text-muted-foreground">
        Day 1 deliverable: foundation, schema, platform libraries, design system and shell. Sample
        content only — authentication arrives on Day 2 and the dispatch queue on Day 3.
      </p>
    </div>
  );
}
