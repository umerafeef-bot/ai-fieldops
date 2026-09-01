import { requireViewerCan } from '@/lib/auth/context';
import { prisma } from '@/lib/db';
import { PageHeader } from '@/components/layout/page-header';
import { SecurityDashboard } from './security-dashboard';

export const metadata = { title: 'Security — Admin' };

export default async function AdminSecurityPage(): Promise<React.JSX.Element> {
  await requireViewerCan('security:manage');

  const [users, activeSessions, recentSessions] = await Promise.all([
    prisma.user.findMany({
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        twoFactorEnabled: true,
        failedLoginAttempts: true,
        lockedUntil: true,
        lastLoginAt: true,
      },
      orderBy: { lastLoginAt: 'desc' },
    }),

    prisma.session.count({
      where: { revokedAt: null, expiresAt: { gt: new Date() } },
    }),

    prisma.session.findMany({
      select: {
        id: true,
        ipAddress: true,
        userAgent: true,
        twoFactorSatisfied: true,
        createdAt: true,
        lastUsedAt: true,
        expiresAt: true,
        revokedAt: true,
        user: { select: { name: true, email: true, role: true } },
      },
      orderBy: { lastUsedAt: 'desc' },
      take: 50,
    }),
  ]);

  const tfaEnabledCount = users.filter((u) => u.twoFactorEnabled).length;
  const lockedCount = users.filter((u) => u.lockedUntil && new Date(u.lockedUntil) > new Date()).length;

  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader
        title="Security"
        description="Sessions, two-factor authentication policy and sign-in rules."
      />
      <SecurityDashboard
        stats={{
          totalUsers: users.length,
          tfaEnabledCount,
          lockedCount,
          activeSessions,
        }}
        sessions={recentSessions}
        users={users}
      />
    </div>
  );
}
