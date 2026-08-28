import { PageHeader } from '@/components/layout/page-header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { requireViewerCan } from '@/lib/auth/context';
import { prisma } from '@/lib/db';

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
                <div key={req.id} className="flex flex-col gap-1 border-b border-border pb-3 last:border-0 last:pb-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">{req.reference}</span>
                    <span className="text-xs text-muted-foreground">{req.priority}</span>
                    <span className="text-xs text-muted-foreground">{req.status}</span>
                  </div>
                  <p className="text-sm">{req.title}</p>
                  <p className="text-xs text-muted-foreground">{req.customer.name} · {req.customer.companyName}</p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
