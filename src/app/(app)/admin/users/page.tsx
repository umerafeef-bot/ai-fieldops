import { requireViewerCan } from '@/lib/auth/context';
import { prisma } from '@/lib/db';
import { PageHeader } from '@/components/layout/page-header';
import { UsersTable } from './users-table';

export const metadata = { title: 'People — Admin' };

export default async function AdminUsersPage(): Promise<React.JSX.Element> {
  await requireViewerCan('user:read');

  const users = await prisma.user.findMany({
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      status: true,
      twoFactorEnabled: true,
      lastLoginAt: true,
      createdAt: true,
      _count: {
        select: {
          sessions: { where: { revokedAt: null } },
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader
        title="People"
        description="Manage accounts, roles and access across your organisation."
      />
      <UsersTable users={users} />
    </div>
  );
}
