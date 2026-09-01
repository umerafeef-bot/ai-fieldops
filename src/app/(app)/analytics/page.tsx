import { requireViewerCan } from '@/lib/auth/context';
import { prisma } from '@/lib/db';
import { PageHeader } from '@/components/layout/page-header';
import { AnalyticsDashboard } from './analytics-dashboard';

export const metadata = { title: 'Analytics' };

export default async function AnalyticsPage(): Promise<React.JSX.Element> {
  const viewer = await requireViewerCan('analytics:read');
  const orgId = viewer.organizationId;

  // Run all queries in parallel
  const [
    totalRequests,
    requestsByStatus,
    requestsByPriority,
    totalJobs,
    jobsByStatus,
    activeTechnicians,
    totalCustomers,
    completedJobsWithTiming,
    recentFeedback,
    jobsByCategory,
  ] = await Promise.all([
    prisma.serviceRequest.count({ where: { organizationId: orgId } }),

    prisma.serviceRequest.groupBy({
      by: ['status'],
      where: { organizationId: orgId },
      _count: true,
    }),

    prisma.serviceRequest.groupBy({
      by: ['priority'],
      where: { organizationId: orgId },
      _count: true,
    }),

    prisma.job.count({ where: { organizationId: orgId } }),

    prisma.job.groupBy({
      by: ['status'],
      where: { organizationId: orgId },
      _count: true,
    }),

    prisma.technician.count({
      where: { organizationId: orgId, archivedAt: null },
    }),

    prisma.customer.count({
      where: { organizationId: orgId, archivedAt: null },
    }),

    prisma.job.findMany({
      where: {
        organizationId: orgId,
        status: 'COMPLETED',
        startedAt: { not: null },
        completedAt: { not: null },
      },
      select: { startedAt: true, completedAt: true, assignedAt: true },
      orderBy: { completedAt: 'desc' },
      take: 100,
    }),

    prisma.feedback.findMany({
      where: { organizationId: orgId },
      select: { rating: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    }),

    prisma.serviceRequest.groupBy({
      by: ['category'],
      where: { organizationId: orgId, category: { not: null } },
      _count: true,
    }),
  ]);

  // Compute metrics
  const activeJobCount = jobsByStatus.reduce((sum, s) => {
    if (['PENDING', 'ACCEPTED', 'TRAVELING', 'IN_PROGRESS', 'PAUSED'].includes(s.status)) {
      return sum + s._count;
    }
    return sum;
  }, 0);

  const urgentRequestCount = requestsByPriority.reduce((sum, p) => {
    if (['CRITICAL', 'URGENT'].includes(p.priority)) {
      return sum + p._count;
    }
    return sum;
  }, 0);

  const completedJobCount = jobsByStatus.find((s) => s.status === 'COMPLETED')?._count ?? 0;

  // Average resolution time (hours)
  const avgResolutionHours =
    completedJobsWithTiming.length > 0
      ? completedJobsWithTiming.reduce((sum, j) => {
          const ms = j.completedAt!.getTime() - j.startedAt!.getTime();
          return sum + ms;
        }, 0) /
        completedJobsWithTiming.length /
        (1000 * 60 * 60)
      : 0;

  // Average response time (hours) — time from assignment to start
  const avgResponseHours =
    completedJobsWithTiming.filter((j) => j.assignedAt).length > 0
      ? completedJobsWithTiming
          .filter((j) => j.assignedAt)
          .reduce((sum, j) => {
            const ms = j.startedAt!.getTime() - j.assignedAt!.getTime();
            return sum + ms;
          }, 0) /
        completedJobsWithTiming.filter((j) => j.assignedAt).length /
        (1000 * 60 * 60)
      : 0;

  // Average feedback rating
  const avgRating =
    recentFeedback.length > 0
      ? recentFeedback.reduce((sum, f) => sum + f.rating, 0) / recentFeedback.length
      : 0;

  // Build chart data
  const statusChartData = requestsByStatus.map((s) => ({
    name: s.status.replace('_', ' '),
    value: s._count,
  }));

  const priorityChartData = requestsByPriority.map((p) => ({
    name: p.priority,
    value: p._count,
  }));

  const jobStatusChartData = jobsByStatus.map((s) => ({
    name: s.status.replace('_', ' '),
    value: s._count,
  }));

  const categoryChartData = jobsByCategory.map((c) => ({
    name: c.category ?? 'Uncategorized',
    value: c._count,
  }));

  // Jobs completed over time (last 30 days)
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const recentCompletedJobs = await prisma.job.findMany({
    where: {
      organizationId: orgId,
      status: 'COMPLETED',
      completedAt: { gte: thirtyDaysAgo },
    },
    select: { completedAt: true },
  });

  const jobsOverTime: Record<string, number> = {};
  for (const job of recentCompletedJobs) {
    if (job.completedAt) {
      const day = job.completedAt.toISOString().split('T')[0] ?? '';
      if (day) {
        jobsOverTime[day] = (jobsOverTime[day] ?? 0) + 1;
      }
    }
  }

  const jobsOverTimeData = Object.entries(jobsOverTime)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, count]) => ({
      date,
      jobs: count,
    }));

  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader
        title="Analytics"
        description="Volumes, SLA performance and utilisation across your organisation."
      />

      <AnalyticsDashboard
        metrics={{
          totalRequests,
          totalJobs,
          activeJobCount,
          urgentRequestCount,
          completedJobCount,
          activeTechnicians,
          totalCustomers,
          avgResolutionHours: Math.round(avgResolutionHours * 10) / 10,
          avgResponseHours: Math.round(avgResponseHours * 10) / 10,
          avgRating: Math.round(avgRating * 10) / 10,
        }}
        charts={{
          statusChartData,
          priorityChartData,
          jobStatusChartData,
          categoryChartData,
          jobsOverTimeData,
        }}
      />
    </div>
  );
}
