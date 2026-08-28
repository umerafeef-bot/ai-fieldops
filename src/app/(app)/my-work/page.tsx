import { PageHeader } from '@/components/layout/page-header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { requireViewerCan, getViewer } from '@/lib/auth/context';
import { prisma } from '@/lib/db';

export default async function MyWorkPage(): Promise<React.JSX.Element> {
  const viewer = await requireViewerCan('job:accept');
  const technician = await prisma.technician.findFirst({
    where: { organizationId: viewer.organizationId, userId: viewer.id },
    select: { id: true },
  });

  const jobs = technician
    ? await prisma.job.findMany({
        where: { organizationId: viewer.organizationId, technicianId: technician.id },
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
              description: true,
              priority: true,
              customer: { select: { id: true, name: true, companyName: true } },
            },
          },
        },
      })
    : [];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="My work" description="Jobs assigned to you." />
      <Card>
        <CardHeader>
          <CardTitle>Assigned jobs</CardTitle>
        </CardHeader>
        <CardContent>
          {jobs.length === 0 ? (
            <p className="text-sm text-muted-foreground">No jobs assigned to you yet.</p>
          ) : (
            <div className="flex flex-col gap-4">
              {jobs.map((job) => (
                <div key={job.id} className="flex flex-col gap-1 border-b border-border pb-3 last:border-0 last:pb-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">{job.reference}</span>
                    <span className="text-xs text-muted-foreground">{job.status}</span>
                  </div>
                  <p className="text-sm">{job.serviceRequest.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {job.serviceRequest.customer.name} · {job.serviceRequest.customer.companyName}
                  </p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
