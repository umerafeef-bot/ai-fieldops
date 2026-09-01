import { requireViewerCan } from '@/lib/auth/context';
import { prisma } from '@/lib/db';
import { PageHeader } from '@/components/layout/page-header';
import { AuditLogTable } from './audit-log-table';

export const metadata = { title: 'Audit Log — Admin' };

export default async function AdminAuditPage(): Promise<React.JSX.Element> {
  await requireViewerCan('audit:read');

  const logs = await prisma.auditLog.findMany({
    select: {
      id: true,
      actorLabel: true,
      actorRole: true,
      action: true,
      entityType: true,
      entityId: true,
      summary: true,
      ipAddress: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'desc' },
    take: 200,
  });

  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader
        title="Audit Log"
        description="Who changed what, and when. This log is append-only and cannot be modified."
      />
      <AuditLogTable logs={logs} />
    </div>
  );
}
