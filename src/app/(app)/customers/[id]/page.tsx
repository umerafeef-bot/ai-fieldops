import { notFound } from 'next/navigation';
import Link from 'next/link';
import { PageHeader } from '@/components/layout/page-header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PriorityBadge } from '@/components/domain/priority-badge';
import { StatusBadge } from '@/components/domain/status-badge';
import { requireViewerCan } from '@/lib/auth/context';
import { prisma } from '@/lib/db';
import { SERVICE_REQUEST_STATUS_META } from '@/lib/domain/status';

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<React.JSX.Element> {
  const { id } = await params;
  const viewer = await requireViewerCan('customer:read');

  const customer = await prisma.customer.findFirst({
    where: { id, organizationId: viewer.organizationId },
    include: {
      serviceRequests: {
        orderBy: { submittedAt: 'desc' },
        take: 20,
        select: {
          id: true,
          reference: true,
          title: true,
          priority: true,
          status: true,
          category: true,
          submittedAt: true,
          completedAt: true,
          jobs: {
            select: {
              id: true,
              reference: true,
              technician: {
                select: { user: { select: { name: true } } },
              },
            },
          },
        },
      },
      feedback: {
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: {
          id: true,
          rating: true,
          comment: true,
          createdAt: true,
          serviceRequest: { select: { reference: true } },
        },
      },
    },
  });

  if (!customer) {
    notFound();
  }

  const openRequests = customer.serviceRequests.filter(
    (r) => !SERVICE_REQUEST_STATUS_META[r.status].terminal,
  );

  const avgRating =
    customer.feedback.length > 0
      ? customer.feedback.reduce((sum, f) => sum + (f.rating ?? 0), 0) / customer.feedback.length
      : null;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={customer.name}
        description={customer.companyName ?? customer.email ?? undefined}
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/customers">Back to customers</Link>
          </Button>
        }
      />

      {/* Stats */}
      <div className="grid gap-4 tablet:grid-cols-3">
        <Card>
          <CardContent className="flex flex-col items-center gap-1 p-4">
            <span className="text-2xl font-bold">{customer.serviceRequests.length}</span>
            <span className="text-xs text-muted-foreground">Total requests</span>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex flex-col items-center gap-1 p-4">
            <span className="text-2xl font-bold">{openRequests.length}</span>
            <span className="text-xs text-muted-foreground">Open requests</span>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex flex-col items-center gap-1 p-4">
            <span className="text-2xl font-bold">
              {avgRating != null ? `${avgRating.toFixed(1)} / 5` : '—'}
            </span>
            <span className="text-xs text-muted-foreground">Avg rating</span>
          </CardContent>
        </Card>
      </div>

      {/* Contact Info */}
      <Card>
        <CardHeader>
          <CardTitle>Contact details</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 tablet:grid-cols-2">
            <div className="flex flex-col gap-1">
              <span className="text-xs text-muted-foreground">Name</span>
              <span className="text-sm font-medium">{customer.name}</span>
            </div>
            {customer.email && (
              <div className="flex flex-col gap-1">
                <span className="text-xs text-muted-foreground">Email</span>
                <span className="text-sm">{customer.email}</span>
              </div>
            )}
            {customer.phone && (
              <div className="flex flex-col gap-1">
                <span className="text-xs text-muted-foreground">Phone</span>
                <span className="text-sm">{customer.phone}</span>
              </div>
            )}
            {customer.companyName && (
              <div className="flex flex-col gap-1">
                <span className="text-xs text-muted-foreground">Company</span>
                <span className="text-sm">{customer.companyName}</span>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Service History */}
      <Card>
        <CardHeader>
          <CardTitle>Service history ({customer.serviceRequests.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {customer.serviceRequests.length === 0 ? (
            <p className="text-xs text-muted-foreground">No service requests yet.</p>
          ) : (
            <div className="flex flex-col gap-3">
              {customer.serviceRequests.map((req) => (
                <Link
                  key={req.id}
                  href={`/requests/${req.id}`}
                  className="flex items-center justify-between rounded-md border border-border p-3 transition-colors hover:bg-accent"
                >
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium">{req.reference}</span>
                      <PriorityBadge priority={req.priority} />
                    </div>
                    <p className="text-sm text-muted-foreground">{req.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {new Date(req.submittedAt).toLocaleDateString()}
                      {req.completedAt && ` → ${new Date(req.completedAt).toLocaleDateString()}`}
                    </p>
                  </div>
                  <StatusBadge meta={SERVICE_REQUEST_STATUS_META[req.status]} />
                </Link>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Feedback */}
      {customer.feedback.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Feedback ({customer.feedback.length})</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col gap-3">
              {customer.feedback.map((fb) => (
                <div key={fb.id} className="rounded-md border border-border p-3">
                  <div className="flex items-center gap-2">
                    {fb.rating && (
                      <Badge variant="info">{fb.rating}/5</Badge>
                    )}
                    {fb.serviceRequest && (
                      <Badge variant="neutral">{fb.serviceRequest.reference}</Badge>
                    )}
                    <span className="text-xs text-muted-foreground">
                      {new Date(fb.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  {fb.comment && (
                    <p className="mt-2 text-sm text-muted-foreground">{fb.comment}</p>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
