import Link from 'next/link';
import { PageHeader } from '@/components/layout/page-header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { StatusBadge } from '@/components/domain/status-badge';
import { requireViewerCan } from '@/lib/auth/context';
import { prisma } from '@/lib/db';
import { JOB_STATUS_META } from '@/lib/domain/status';

export default async function JobsPage(): Promise<React.JSX.Element> {
  const viewer = await requireViewerCan('job:read');
  const jobs = await prisma.job.findMany({
    where: { organizationId: viewer.organizationId },
    orderBy: { assignedAt: 'desc' },
    take: 50,
    select: {
      id: true,
      reference: true,
      status: true,
      version: true,
      assignedAt: true,
      startedAt: true,
      completedAt: true,
      workedMinutes: true,
      serviceRequest: {
        select: {
          id: true,
          reference: true,
          title: true,
          priority: true,
          customer: { select: { id: true, name: true, companyName: true } },
        },
      },
      technician: {
        select: {
          id: true,
          user: { select: { id: true, name: true, email: true } },
        },
      },
    },
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Jobs" description="Dispatched field work." />
      <Card>
        <CardHeader>
          <CardTitle>Recent jobs</CardTitle>
        </CardHeader>
        <CardContent>
          {jobs.length === 0 ? (
            <p className="text-sm text-muted-foreground">No jobs yet.</p>
          ) : (
            <div className="flex flex-col gap-4">
              {jobs.map((job) => (
                <Link
                  key={job.id}
                  href={`/jobs/${job.id}`}
                  className="flex flex-col gap-1 border-b border-border pb-3 transition-colors hover:bg-accent/50 rounded-sm px-1 -mx-1 last:border-0 last:pb-0"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">{job.reference}</span>
                    <StatusBadge meta={JOB_STATUS_META[job.status]} />
                    {job.workedMinutes != null && (
                      <Badge variant="neutral">{job.workedMinutes}m</Badge>
                    )}
                  </div>
                  <p className="text-sm">{job.serviceRequest.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {job.serviceRequest.customer.name} · {job.technician?.user.name ?? 'Unassigned'}
                  </p>
                </Link>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
