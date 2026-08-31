import { notFound } from 'next/navigation';
import Link from 'next/link';
import { PageHeader } from '@/components/layout/page-header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { PriorityBadge } from '@/components/domain/priority-badge';
import { StatusBadge } from '@/components/domain/status-badge';
import { Button } from '@/components/ui/button';
import { requireViewerCan } from '@/lib/auth/context';
import { prisma } from '@/lib/db';
import { SERVICE_REQUEST_STATUS_META } from '@/lib/domain/status';
import { AnalyzeRequestButton } from './analyze-button';
import { RecommendTechnicianButton } from './recommend-button';

export default async function RequestDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<React.JSX.Element> {
  const { id } = await params;
  const viewer = await requireViewerCan('request:read');

  const request = await prisma.serviceRequest.findFirst({
    where: { id, organizationId: viewer.organizationId },
    include: {
      customer: { select: { id: true, name: true, email: true, phone: true, companyName: true } },
      createdBy: { select: { id: true, name: true, email: true } },
      jobs: {
        select: {
          id: true,
          reference: true,
          status: true,
          assignedAt: true,
          completedAt: true,
          technician: {
            select: { id: true, user: { select: { name: true } } },
          },
        },
        orderBy: { createdAt: 'desc' },
      },
      requiredSkills: {
        include: { skill: { select: { name: true } } },
      },
      aiAnalyses: {
        orderBy: { createdAt: 'desc' },
        take: 5,
      },
      attachments: {
        orderBy: { createdAt: 'desc' },
        take: 10,
      },
      feedback: true,
    },
  });

  if (!request) {
    notFound();
  }

  const statusMeta = SERVICE_REQUEST_STATUS_META[request.status];

  const address = [request.addressLine1, request.addressLine2, request.city, request.region, request.postalCode]
    .filter(Boolean)
    .join(', ');

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={request.reference}
        description={request.title}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/requests">Back to requests</Link>
            </Button>
            <AnalyzeRequestButton requestId={request.id} title={request.title} description={request.description} customerName={request.customer.name} />
            <RecommendTechnicianButton requestId={request.id} category={request.category} requiredSkills={request.requiredSkills.map((rs) => rs.skill.name)} estimatedDurationMinutes={request.estimatedDurationMinutes} />
          </div>
        }
      />

      {/* Status and Priority */}
      <div className="flex flex-wrap items-center gap-3">
        <StatusBadge meta={statusMeta} describe />
        <PriorityBadge priority={request.priority} />
        {request.triageConfirmed ? (
          <Badge variant="success">Triage confirmed</Badge>
        ) : (
          <Badge variant="warning">Awaiting triage</Badge>
        )}
      </div>

      {/* Main Info Grid */}
      <div className="grid gap-4 tablet:grid-cols-2 desktop:grid-cols-3">
        {/* Customer Card */}
        <Card>
          <CardHeader>
            <CardTitle>Customer</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col gap-1.5">
              <p className="text-sm font-medium">{request.customer.name}</p>
              {request.customer.companyName && (
                <p className="text-xs text-muted-foreground">{request.customer.companyName}</p>
              )}
              {request.customer.email && (
                <p className="text-xs text-muted-foreground">{request.customer.email}</p>
              )}
              {request.customer.phone && (
                <p className="text-xs text-muted-foreground">{request.customer.phone}</p>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Service Address */}
        <Card>
          <CardHeader>
            <CardTitle>Service address</CardTitle>
          </CardHeader>
          <CardContent>
            {address ? (
              <p className="text-sm">{address}</p>
            ) : (
              <p className="text-xs text-muted-foreground">No address recorded</p>
            )}
          </CardContent>
        </Card>

        {/* Triage Info */}
        <Card>
          <CardHeader>
            <CardTitle>Triage details</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col gap-2">
              {request.category && (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">Category:</span>
                  <Badge variant="outline">{request.category}</Badge>
                </div>
              )}
              {request.estimatedDurationMinutes && (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">Est. duration:</span>
                  <span className="text-sm">{request.estimatedDurationMinutes} min</span>
                </div>
              )}
              {request.requiredSkills.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {request.requiredSkills.map((rs) => (
                    <Badge key={rs.id} variant="info">
                      {rs.skill.name}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Description */}
      <Card>
        <CardHeader>
          <CardTitle>Description</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="whitespace-pre-wrap text-sm">{request.description}</p>
        </CardContent>
      </Card>

      {/* SLA Timestamps */}
      <Card>
        <CardHeader>
          <CardTitle>Timeline</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 tablet:grid-cols-2 desktop:grid-cols-4">
            <div className="flex flex-col gap-1">
              <span className="text-xs text-muted-foreground">Submitted</span>
              <span className="text-sm font-medium">
                {new Date(request.submittedAt).toLocaleDateString()}{' '}
                {new Date(request.submittedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
            {request.respondedAt && (
              <div className="flex flex-col gap-1">
                <span className="text-xs text-muted-foreground">First response</span>
                <span className="text-sm font-medium">
                  {new Date(request.respondedAt).toLocaleDateString()}{' '}
                  {new Date(request.respondedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            )}
            {request.completedAt && (
              <div className="flex flex-col gap-1">
                <span className="text-xs text-muted-foreground">Completed</span>
                <span className="text-sm font-medium">
                  {new Date(request.completedAt).toLocaleDateString()}{' '}
                  {new Date(request.completedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            )}
            {request.resolveBy && (
              <div className="flex flex-col gap-1">
                <span className="text-xs text-muted-foreground">Resolve by</span>
                <span className="text-sm font-medium">
                  {new Date(request.resolveBy).toLocaleDateString()}
                </span>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Jobs */}
      {request.jobs.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Jobs ({request.jobs.length})</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col gap-3">
              {request.jobs.map((job) => (
                <Link
                  key={job.id}
                  href={`/jobs/${job.id}`}
                  className="flex items-center justify-between rounded-md border border-border p-3 transition-colors hover:bg-accent"
                >
                  <div className="flex flex-col gap-1">
                    <span className="text-sm font-medium">{job.reference}</span>
                    <span className="text-xs text-muted-foreground">
                      {job.technician?.user.name ?? 'Unassigned'}
                    </span>
                  </div>
                  <Badge variant="info">{job.status}</Badge>
                </Link>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* AI Analyses */}
      {request.aiAnalyses.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>AI analyses ({request.aiAnalyses.length})</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col gap-3">
              {request.aiAnalyses.map((analysis) => (
                <div key={analysis.id} className="rounded-md border border-border p-3">
                  <div className="flex items-center gap-2">
                    <Badge variant="info">{analysis.workflow}</Badge>
                    <Badge variant={analysis.status === 'SUCCEEDED' ? 'success' : analysis.status === 'FAILED' ? 'danger' : 'warning'}>
                      {analysis.status}
                    </Badge>
                    {analysis.confidence != null && (
                      <span className="text-xs text-muted-foreground">
                        {Math.round(analysis.confidence * 100)}% confidence
                      </span>
                    )}
                  </div>
                  {analysis.validatedOutput && (
                    <pre className="mt-2 whitespace-pre-wrap text-xs text-muted-foreground">
                      {JSON.stringify(analysis.validatedOutput, null, 2)}
                    </pre>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Feedback */}
      {request.feedback && (
        <Card>
          <CardHeader>
            <CardTitle>Customer feedback</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col gap-1">
              {request.feedback.rating && (
                <div className="flex items-center gap-2">
                  <span className="text-sm">Rating:</span>
                  <span className="text-sm font-medium">{request.feedback.rating}/5</span>
                </div>
              )}
              {request.feedback.comment && (
                <p className="text-sm text-muted-foreground">{request.feedback.comment}</p>
              )}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
