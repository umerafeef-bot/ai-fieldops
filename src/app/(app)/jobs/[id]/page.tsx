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
import { JOB_STATUS_META } from '@/lib/domain/status';
import { SummaryButton } from './summary-button';

export default async function JobDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<React.JSX.Element> {
  const { id } = await params;
  const viewer = await requireViewerCan('job:read');

  // Query 1: Get the job with simple scalar fields and first-level relations
  const job = await prisma.job.findFirst({
    where: { id, organizationId: viewer.organizationId },
    select: {
      id: true,
      reference: true,
      status: true,
      version: true,
      assignedAt: true,
      acceptedAt: true,
      startedAt: true,
      completedAt: true,
      workedMinutes: true,
      resolutionNotes: true,
      aiSummary: true,
      aiSummaryAcceptedAt: true,
      serviceRequest: {
        select: {
          id: true,
          reference: true,
          title: true,
          priority: true,
        },
      },
      technician: {
        select: {
          id: true,
          availability: true,
          user: { select: { id: true, name: true, email: true } },
        },
      },
    },
  });

  if (!job) {
    notFound();
  }

  // Query 2: Get customer info from the service request's customer
  const customer = await prisma.customer.findFirst({
    where: {
      serviceRequests: { some: { id: job.serviceRequest.id } },
      organizationId: viewer.organizationId,
    },
    select: { id: true, name: true, email: true, phone: true, companyName: true },
  });

  // Query 3: Get notes, parts, and attachments in parallel
  const [notes, parts, attachments] = await Promise.all([
    prisma.jobNote.findMany({
      where: { jobId: job.id },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        body: true,
        customerVisible: true,
        createdAt: true,
        author: { select: { name: true } },
      },
    }),
    prisma.jobPart.findMany({
      where: { jobId: job.id },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        quantity: true,
        unitCost: true,
        createdAt: true,
      },
    }),
    prisma.attachment.findMany({
      where: { jobId: job.id },
      orderBy: { createdAt: 'desc' },
      take: 10,        select: {
          id: true,
          fileName: true,
          mimeType: true,
          sizeBytes: true,
          createdAt: true,
        },
    }),
  ]);

  const statusMeta = JOB_STATUS_META[job.status];
  const srPriority = job.serviceRequest.priority;

  const totalPartsCost = parts.reduce((sum, p) => {
    const cost = p.unitCost != null ? Number(p.unitCost) : 0;
    return sum + cost * p.quantity;
  }, 0);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={job.reference}
        description={job.serviceRequest.title}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/jobs">Back to jobs</Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href={`/requests/${job.serviceRequest.id}`}>View request</Link>
            </Button>
            <SummaryButton jobId={job.id} notes={notes.map((n) => n.body)} parts={parts.map((p) => `${p.name} x${p.quantity}`)} resolutionNotes={job.resolutionNotes ?? undefined} />
          </div>
        }
      />

      {/* Status bar */}
      <div className="flex flex-wrap items-center gap-3">
        <StatusBadge meta={statusMeta} describe />
        <PriorityBadge priority={srPriority} />
        <span className="text-xs text-muted-foreground">Version {job.version}</span>
      </div>

      {/* Main Grid */}
      <div className="grid gap-4 tablet:grid-cols-2 desktop:grid-cols-3">
        {/* Technician Card */}
        <Card>
          <CardHeader>
            <CardTitle>Technician</CardTitle>
          </CardHeader>
          <CardContent>
            {job.technician ? (
              <div className="flex flex-col gap-1.5">
                <p className="text-sm font-medium">{job.technician.user.name}</p>
                <p className="text-xs text-muted-foreground">{job.technician.user.email}</p>
                <Badge variant="info" className="w-fit">{job.technician.availability}</Badge>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Unassigned</p>
            )}
          </CardContent>
        </Card>

        {/* Customer Card */}
        <Card>
          <CardHeader>
            <CardTitle>Customer</CardTitle>
          </CardHeader>
          <CardContent>
            {customer ? (
              <div className="flex flex-col gap-1.5">
                <p className="text-sm font-medium">{customer.name}</p>
                {customer.companyName && (
                  <p className="text-xs text-muted-foreground">{customer.companyName}</p>
                )}
                {customer.email && (
                  <p className="text-xs text-muted-foreground">{customer.email}</p>
                )}
                {customer.phone && (
                  <p className="text-xs text-muted-foreground">{customer.phone}</p>
                )}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">No customer info</p>
            )}
          </CardContent>
        </Card>

        {/* Timeline Card */}
        <Card>
          <CardHeader>
            <CardTitle>Timeline</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col gap-2">
              {job.assignedAt && (
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">Assigned</span>
                  <span className="text-xs font-medium">
                    {new Date(job.assignedAt).toLocaleDateString()}
                  </span>
                </div>
              )}
              {job.acceptedAt && (
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">Accepted</span>
                  <span className="text-xs font-medium">
                    {new Date(job.acceptedAt).toLocaleDateString()}
                  </span>
                </div>
              )}
              {job.startedAt && (
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">Started</span>
                  <span className="text-xs font-medium">
                    {new Date(job.startedAt).toLocaleDateString()}
                  </span>
                </div>
              )}
              {job.completedAt && (
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">Completed</span>
                  <span className="text-xs font-medium">
                    {new Date(job.completedAt).toLocaleDateString()}
                  </span>
                </div>
              )}
              {job.workedMinutes != null && (
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">Time worked</span>
                  <span className="text-xs font-medium">{job.workedMinutes} min</span>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Resolution notes */}
      {job.resolutionNotes && (
        <Card>
          <CardHeader>
            <CardTitle>Resolution notes</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="whitespace-pre-wrap text-sm">{job.resolutionNotes}</p>
          </CardContent>
        </Card>
      )}

      {/* AI Summary */}
      {job.aiSummary && (
        <Card className="border-success/25 bg-success/5">
          <CardHeader>
            <CardTitle className="text-success">AI-generated summary</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="whitespace-pre-wrap text-sm">{job.aiSummary}</p>
            {job.aiSummaryAcceptedAt && (
              <p className="mt-2 text-xs text-muted-foreground">
                Generated {new Date(job.aiSummaryAcceptedAt).toLocaleString()}
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {/* Job Notes */}
      <Card>
        <CardHeader>
          <CardTitle>Notes ({notes.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {notes.length === 0 ? (
            <p className="text-xs text-muted-foreground">No notes yet.</p>
          ) : (
            <div className="flex flex-col gap-3">
              {notes.map((note) => (
                <div key={note.id} className="rounded-md border border-border p-3">
                  <div className="flex items-center gap-2">
                    {note.author && (
                      <span className="text-xs font-medium">{note.author.name}</span>
                    )}
                    <span className="text-xs text-muted-foreground">
                      {new Date(note.createdAt).toLocaleString()}
                    </span>
                    {note.customerVisible && (
                      <Badge variant="info">Customer visible</Badge>
                    )}
                  </div>
                  <p className="mt-1 whitespace-pre-wrap text-sm">{note.body}</p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Parts */}
      <Card>
        <CardHeader>
          <CardTitle>Parts ({parts.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {parts.length === 0 ? (
            <p className="text-xs text-muted-foreground">No parts recorded.</p>
          ) : (
            <div className="flex flex-col gap-2">
              {parts.map((part) => (
                <div key={part.id} className="flex items-center justify-between border-b border-border pb-2 last:border-0 last:pb-0">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-sm font-medium">{part.name}</span>
                    <span className="text-xs text-muted-foreground">
                      Qty: {part.quantity}
                      {part.unitCost != null && ` · $${Number(part.unitCost).toFixed(2)} each`}
                    </span>
                  </div>
                  {part.unitCost != null && (
                    <span className="text-sm font-medium">
                      ${(Number(part.unitCost) * part.quantity).toFixed(2)}
                    </span>
                  )}
                </div>
              ))}
              {totalPartsCost > 0 && (
                <div className="flex items-center justify-between border-t border-border pt-2">
                  <span className="text-sm font-medium">Total parts cost</span>
                  <span className="text-sm font-semibold">${totalPartsCost.toFixed(2)}</span>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Attachments */}
      {attachments.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Attachments ({attachments.length})</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col gap-2">
              {attachments.map((attachment) => (
                <div key={attachment.id} className="flex items-center justify-between rounded-md border border-border p-2">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-sm">{attachment.fileName}</span>
                    <span className="text-xs text-muted-foreground">
                      {attachment.mimeType} · {Math.round(attachment.sizeBytes / 1024)} KB
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
