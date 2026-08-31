import Link from 'next/link';
import { PageHeader } from '@/components/layout/page-header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { requireViewerCan } from '@/lib/auth/context';
import { prisma } from '@/lib/db';
import { TECHNICIAN_AVAILABILITY_META } from '@/lib/domain/status';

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
              {technicians.map((tech) => {
                const avail = TECHNICIAN_AVAILABILITY_META[tech.availability];
                return (
                  <Link
                    key={tech.id}
                    href={`/technicians/${tech.id}`}
                    className="flex flex-col gap-1 border-b border-border pb-3 transition-colors hover:bg-accent/50 rounded-sm px-1 -mx-1 last:border-0 last:pb-0"
                  >
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium">{tech.user.name}</p>
                      <Badge variant={avail.tone}>{avail.label}</Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {tech.user.email} · Max {tech.maxConcurrentJobs} concurrent jobs
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Skills: {tech.skills.map((s) => s.skill.name).join(', ') || 'None'}
                    </p>
                  </Link>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
