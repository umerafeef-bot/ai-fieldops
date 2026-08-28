import { PageHeader } from '@/components/layout/page-header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { requireViewerCan } from '@/lib/auth/context';
import { prisma } from '@/lib/db';

export default async function TechniciansPage(): Promise<React.JSX.Element> {
  const viewer = await requireViewerCan('technician:read');
  const technicians = await prisma.technician.findMany({
    where: { organizationId: viewer.organizationId, archivedAt: null },
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      employeeCode: true,
      availability: true,
      maxConcurrentJobs: true,
      lastLatitude: true,
      lastLongitude: true,
      lastLocationAt: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          avatarUrl: true,
        },
      },
      skills: {
        select: {
          proficiency: true,
          skill: { select: { id: true, key: true, name: true, description: true } },
        },
      },
    },
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Technicians" description="Skills, availability and workload." />
      <Card>
        <CardHeader>
          <CardTitle>Technicians</CardTitle>
        </CardHeader>
        <CardContent>
          {technicians.length === 0 ? (
            <p className="text-sm text-muted-foreground">No technicians yet.</p>
          ) : (
            <div className="flex flex-col gap-4">
              {technicians.map((tech) => (
                <div key={tech.id} className="flex flex-col gap-1 border-b border-border pb-3 last:border-0 last:pb-0">
                  <p className="text-sm font-medium">{tech.user.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {tech.user.email} · {tech.availability} · {tech.maxConcurrentJobs} max jobs
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Skills: {tech.skills.map((s) => s.skill.name).join(', ') || 'None'}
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
