import Link from 'next/link';
import { PageHeader } from '@/components/layout/page-header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { PriorityBadge } from '@/components/domain/priority-badge';
import { StatusBadge } from '@/components/domain/status-badge';
import { requireViewerCan } from '@/lib/auth/context';
import { prisma } from '@/lib/db';
import { SERVICE_REQUEST_STATUS_META } from '@/lib/domain/status';

export default async function RequestsPage(): Promise<React.JSX.Element> {
  const viewer = await requireViewerCan('request:read');
  const requests = await prisma.serviceRequest.findMany({
    where: { organizationId: viewer.organizationId },
    orderBy: { submittedAt: 'desc' },
    take: 50,
    select: {
      id: true,
      reference: true,
      title: true,
      description: true,
      category: true,
      priority: true,
      status: true,
      triageConfirmed: true,
      submittedAt: true,
      completedAt: true,
      customer: { select: { id: true, name: true, companyName: true } },
    },
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Requests" description="All service requests raised by customers." />
      <Card>
        <CardHeader>
          <CardTitle>Recent requests</CardTitle>
        </CardHeader>
        <CardContent>
          {requests.length === 0 ? (
            <p className="text-sm text-muted-foreground">No requests yet.</p>
          ) : (
            <div className="flex flex-col gap-4">
              {requests.map((req) => (
                <Link
                  key={req.id}
                  href={`/requests/${req.id}`}
                  className="flex flex-col gap-1 border-b border-border pb-3 transition-colors hover:bg-accent/50 rounded-sm px-1 -mx-1 last:border-0 last:pb-0"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">{req.reference}</span>
                    <PriorityBadge priority={req.priority} />
                    <StatusBadge meta={SERVICE_REQUEST_STATUS_META[req.status]} />
                  </div>
                  <p className="text-sm">{req.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {req.customer.name} · {req.customer.companyName}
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
