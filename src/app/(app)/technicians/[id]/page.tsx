import { notFound } from 'next/navigation';
import Link from 'next/link';
import { PageHeader } from '@/components/layout/page-header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/domain/status-badge';
import { requireViewerCan } from '@/lib/auth/context';
import { prisma } from '@/lib/db';
import { TECHNICIAN_AVAILABILITY_META } from '@/lib/domain/status';
import { JOB_STATUS_META } from '@/lib/domain/status';

export default async function TechnicianDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<React.JSX.Element> {
  const { id } = await params;
  const viewer = await requireViewerCan('technician:read');

  const technician = await prisma.technician.findFirst({
    where: { id, organizationId: viewer.organizationId },
    include: {
      user: { select: { id: true, name: true, email: true } },
      skills: {
        include: { skill: { select: { id: true, name: true } } },
        orderBy: { proficiency: 'desc' },
      },
      jobs: {
        orderBy: { assignedAt: 'desc' },
        take: 20,
        select: {
          id: true,
          reference: true,
          status: true,
          assignedAt: true,
          completedAt: true,
          workedMinutes: true,
          serviceRequest: {
            select: {
              id: true,
              reference: true,
              title: true,
              priority: true,
            },
          },
        },
      },
    },
  });

  if (!technician) {
    notFound();
  }

  const availabilityMeta = TECHNICIAN_AVAILABILITY_META[technician.availability];
  const activeJobs = technician.jobs.filter(
    (j) => !JOB_STATUS_META[j.status].terminal,
  );
  const completedJobs = technician.jobs.filter(
    (j) => JOB_STATUS_META[j.status].terminal,
  );
  const totalWorkedMinutes = technician.jobs.reduce(
    (sum, j) => sum + (j.workedMinutes ?? 0),
    0,
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={technician.user.name}
        description={technician.user.email}
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/technicians">Back to technicians</Link>
          </Button>
        }
      />

      {/* Status */}
      <div className="flex items-center gap-3">
        <StatusBadge meta={availabilityMeta} describe />
        {technician.maxConcurrentJobs && (
          <span className="text-xs text-muted-foreground">
            Max {technician.maxConcurrentJobs} concurrent jobs
          </span>
        )}
      </div>

      {/* Stats Grid */}
      <div className="grid gap-4 tablet:grid-cols-4">
        <Card>
          <CardContent className="flex flex-col items-center gap-1 p-4">
            <span className="text-2xl font-bold">{activeJobs.length}</span>
            <span className="text-xs text-muted-foreground">Active jobs</span>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex flex-col items-center gap-1 p-4">
            <span className="text-2xl font-bold">{completedJobs.length}</span>
            <span className="text-xs text-muted-foreground">Completed</span>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex flex-col items-center gap-1 p-4">
            <span className="text-2xl font-bold">
              {totalWorkedMinutes > 0 ? `${Math.round(totalWorkedMinutes / 60)}h` : '—'}
            </span>
            <span className="text-xs text-muted-foreground">Hours worked</span>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex flex-col items-center gap-1 p-4">
            <span className="text-2xl font-bold">{technician.skills.length}</span>
            <span className="text-xs text-muted-foreground">Skills</span>
          </CardContent>
        </Card>
      </div>

      {/* Skills */}
      <Card>
        <CardHeader>
          <CardTitle>Skills</CardTitle>
        </CardHeader>
        <CardContent>
          {technician.skills.length === 0 ? (
            <p className="text-xs text-muted-foreground">No skills assigned.</p>
          ) : (
            <div className="flex flex-col gap-3">
              {technician.skills.map((ts) => (
                <div key={ts.id} className="flex items-center gap-3">
                  <span className="w-32 text-sm font-medium">{ts.skill.name}</span>
                  <div className="flex-1">
                    <div className="h-2 w-full rounded-full bg-muted">
                      <div
                        className="h-2 rounded-full bg-primary"
                        style={{ width: `${Math.min(ts.proficiency * 20, 100)}%` }}
                      />
                    </div>
                  </div>
                  <span className="text-xs text-muted-foreground">{ts.proficiency}/5</span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Recent Jobs */}
      <Card>
        <CardHeader>
          <CardTitle>Recent jobs ({technician.jobs.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {technician.jobs.length === 0 ? (
            <p className="text-xs text-muted-foreground">No jobs assigned yet.</p>
          ) : (
            <div className="flex flex-col gap-3">
              {technician.jobs.map((job) => (
                <Link
                  key={job.id}
                  href={`/jobs/${job.id}`}
                  className="flex items-center justify-between rounded-md border border-border p-3 transition-colors hover:bg-accent"
                >
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium">{job.reference}</span>
                      <Badge variant="info">{job.status}</Badge>
                    </div>
                    <p className="text-sm text-muted-foreground">{job.serviceRequest.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {job.assignedAt ? new Date(job.assignedAt).toLocaleDateString() : ''}
                      {job.workedMinutes != null && ` · ${job.workedMinutes} min`}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
