import type { Prisma, UserRole } from '@prisma/client';
import { prisma } from '@/lib/db';
import { logger } from '@/lib/logger';
import { serverEnv } from '@/lib/env/server';
import { writeAuditLog } from '@/lib/security/audit';
import {
  runComplaintAnalysis,
  runTechnicianRecommendation,
  runJobSummary,
  runBusinessAnalyst,
} from './dify-client';
import type {
  ComplaintAnalysisInput,
  ComplaintAnalysisOutput,
  TechnicianRecommendationInput,
  TechnicianRecommendationOutput,
  JobSummaryInput,
  JobSummaryOutput,
  BusinessAnalystInput,
  BusinessAnalystOutput,
} from './schemas';
import type { AiWorkflow } from '@prisma/client';

// ============================ types =========================================

type Actor = {
  userId?: string | null;
  role?: UserRole | null;
  label?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
};

function toAuditActor(actor: Actor) {
  return {
    userId: actor.userId ?? null,
    role: actor.role ?? null,
    label: actor.label ?? null,
  };
}

// ============================ complaint analysis ===========================

export interface ComplaintAnalysisResult {
  readonly output: ComplaintAnalysisOutput;
  readonly analysisId: string;
}

export async function analyseComplaint(
  input: ComplaintAnalysisInput,
  organizationId: string,
  serviceRequestId: string | undefined,
  actor: Actor,
): Promise<ComplaintAnalysisResult> {
  const analysis = await createAnalysisRecord({
    organizationId,
    serviceRequestId,
    workflow: 'COMPLAINT_ANALYSIS',
  });

  if (!serverEnv.features.ai) {
    await markUnavailable(analysis.id, 'Dify is not configured');
    throw new Error('AI is not configured');
  }

  try {
    const output = await runComplaintAnalysis(input);
    await prisma.aiAnalysis.update({
      where: { id: analysis.id },
      data: {
        status: 'SUCCEEDED',
        validatedOutput: output as unknown as Prisma.InputJsonValue,
        confidence: output.confidence,
        appliedAt: new Date(),
      },
    });

    await writeAuditLog({
      action: 'ai.complaint_analysis',
      entityType: 'AiAnalysis',
      entityId: analysis.id,
      summary: `Complaint analysis completed with confidence ${(output.confidence ?? 0).toFixed(2)}`,
      organizationId,
      actor: toAuditActor(actor),
      requestId: actor.requestId ?? undefined,
    });

    return { output, analysisId: analysis.id };
  } catch (cause) {
    await markFailed(analysis.id, cause);
    throw cause;
  }
}

// ============================ technician recommendation =====================

export interface TechnicianRecommendationResult {
  readonly output: TechnicianRecommendationOutput;
  readonly analysisId: string;
}

export async function recommendTechnician(
  input: TechnicianRecommendationInput,
  organizationId: string,
  serviceRequestId: string | undefined,
  actor: Actor,
): Promise<TechnicianRecommendationResult> {
  const analysis = await createAnalysisRecord({
    organizationId,
    serviceRequestId,
    workflow: 'TECHNICIAN_RECOMMENDATION',
  });

  if (!serverEnv.features.ai) {
    await markUnavailable(analysis.id, 'Dify is not configured');
    throw new Error('AI is not configured');
  }

  try {
    const output = await runTechnicianRecommendation(input);
    await prisma.aiAnalysis.update({
      where: { id: analysis.id },
      data: {
        status: 'SUCCEEDED',
        validatedOutput: output as unknown as Prisma.InputJsonValue,
        confidence: output.candidates[0]?.score,
        appliedAt: new Date(),
      },
    });

    await writeAuditLog({
      action: 'ai.technician_recommended',
      entityType: 'AiAnalysis',
      entityId: analysis.id,
      summary: `Recommended ${output.recommendedTechnicianId ?? 'none'} for request ${serviceRequestId}`,
      organizationId,
      actor: toAuditActor(actor),
      requestId: actor.requestId ?? undefined,
    });

    return { output, analysisId: analysis.id };
  } catch (cause) {
    await markFailed(analysis.id, cause);
    throw cause;
  }
}

// ============================ job summary ==================================

export interface JobSummaryResult {
  readonly output: JobSummaryOutput;
  readonly analysisId: string;
}

export async function summariseJob(
  input: JobSummaryInput,
  organizationId: string,
  serviceRequestId: string | undefined,
  actor: Actor,
): Promise<JobSummaryResult> {
  const analysis = await createAnalysisRecord({
    organizationId,
    serviceRequestId,
    workflow: 'JOB_SUMMARY',
  });

  if (!serverEnv.features.ai) {
    await markUnavailable(analysis.id, 'Dify is not configured');
    throw new Error('AI is not configured');
  }

  try {
    const output = await runJobSummary(input);
    await prisma.aiAnalysis.update({
      where: { id: analysis.id },
      data: {
        status: 'SUCCEEDED',
        validatedOutput: output as unknown as Prisma.InputJsonValue,
        confidence: output.confidence,
        appliedAt: new Date(),
      },
    });

    await writeAuditLog({
      action: 'ai.job_summary',
      entityType: 'AiAnalysis',
      entityId: analysis.id,
      summary: `Job summary generated for ${input.jobId}`,
      organizationId,
      actor: toAuditActor(actor),
      requestId: actor.requestId ?? undefined,
    });

    return { output, analysisId: analysis.id };
  } catch (cause) {
    await markFailed(analysis.id, cause);
    throw cause;
  }
}

// ============================ business analyst =============================

export interface BusinessAnalystResult {
  readonly output: BusinessAnalystOutput;
  readonly analysisId: string;
}

export async function queryBusinessAnalyst(
  input: BusinessAnalystInput,
  organizationId: string,
  actor: Actor,
): Promise<BusinessAnalystResult> {
  const analysis = await createAnalysisRecord({
    organizationId,
    serviceRequestId: undefined,
    workflow: 'BUSINESS_ANALYST',
  });

  if (!serverEnv.features.ai) {
    await markUnavailable(analysis.id, 'Dify is not configured');
    throw new Error('AI is not configured');
  }

  // Fetch real operational data and merge into the question so Dify only needs one input variable
  const dataContext = await buildBusinessContext(organizationId);
  const combinedQuestion = `Operational Data:\n${dataContext}\n\nQuestion: ${input.question}`;

  try {
    const output = await runBusinessAnalyst({ ...input, question: combinedQuestion });
    await prisma.aiAnalysis.update({
      where: { id: analysis.id },
      data: {
        status: 'SUCCEEDED',
        validatedOutput: output as unknown as Prisma.InputJsonValue,
        confidence: output.confidence,
        appliedAt: new Date(),
      },
    });

    await writeAuditLog({
      action: 'ai.business_analyst',
      entityType: 'AiAnalysis',
      entityId: analysis.id,
      summary: `Business analyst query: ${input.question.slice(0, 80)}`,
      organizationId,
      actor: toAuditActor(actor),
      requestId: actor.requestId ?? undefined,
    });

    return { output, analysisId: analysis.id };
  } catch (cause) {
    await markFailed(analysis.id, cause);
    throw cause;
  }
}

// ============================ helpers =======================================

async function createAnalysisRecord(params: {
  organizationId: string;
  serviceRequestId?: string;
  workflow: AiWorkflow;
}) {
  return prisma.aiAnalysis.create({
    data: {
      organizationId: params.organizationId,
      serviceRequestId: params.serviceRequestId,
      workflow: params.workflow,
      status: 'PENDING',
    },
  });
}

async function markUnavailable(id: string, reason: string): Promise<void> {
  await prisma.aiAnalysis.update({
    where: { id },
    data: { status: 'UNAVAILABLE', validationErrors: [reason] },
  });
}

async function markFailed(id: string, cause: unknown): Promise<void> {
  const message = cause instanceof Error ? cause.message : String(cause);
  await prisma.aiAnalysis.update({
    where: { id },
    data: { status: 'FAILED', validationErrors: [message] },
  });
  logger.error('AI workflow failed', cause, { analysisId: id });
}

// ============================ business context builder =====================

/**
 * Gathers real operational data from the database so the Business Analyst AI
 * has actual metrics to reason about, rather than answering blind.
 */
async function buildBusinessContext(organizationId: string): Promise<string> {
  const now = new Date();
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  const [
    totalRequests,
    requestsLast30d,
    requestsByPriority,
    requestsByStatus,
    requestsByCategory,
    totalJobs,
    jobsByStatus,
    completedJobsWithTiming,
    activeTechnicians,
    totalTechnicians,
    totalCustomers,
    recentFeedback,
  ] = await Promise.all([
    prisma.serviceRequest.count({ where: { organizationId } }),
    prisma.serviceRequest.count({ where: { organizationId, submittedAt: { gte: thirtyDaysAgo } } }),
    prisma.serviceRequest.groupBy({ by: ['priority'], where: { organizationId }, _count: true }),
    prisma.serviceRequest.groupBy({ by: ['status'], where: { organizationId }, _count: true }),
    prisma.serviceRequest.groupBy({
      by: ['category'],
      where: { organizationId, category: { not: null } },
      _count: true,
    }),
    prisma.job.count({ where: { organizationId } }),
    prisma.job.groupBy({ by: ['status'], where: { organizationId }, _count: true }),
    prisma.job.findMany({
      where: { organizationId, status: 'COMPLETED', startedAt: { not: null }, completedAt: { not: null } },
      select: { startedAt: true, completedAt: true, workedMinutes: true },
      take: 50,
    }),
    prisma.technician.count({ where: { organizationId, availability: 'AVAILABLE', archivedAt: null } }),
    prisma.technician.count({ where: { organizationId, archivedAt: null } }),
    prisma.customer.count({ where: { organizationId, archivedAt: null } }),
    prisma.feedback.findMany({ where: { organizationId }, select: { rating: true }, take: 50 }),
  ]);

  const completedCount = jobsByStatus.find((s) => s.status === 'COMPLETED')?._count ?? 0;
  const pendingCount = jobsByStatus.find((s) => s.status === 'PENDING')?._count ?? 0;
  const inProgressCount = jobsByStatus.reduce((sum, s) => {
    if (['ACCEPTED', 'TRAVELING', 'IN_PROGRESS', 'PAUSED'].includes(s.status)) return sum + s._count;
    return sum;
  }, 0);

  const urgentCount = requestsByPriority.reduce((sum, p) => {
    if (['CRITICAL', 'URGENT'].includes(p.priority)) return sum + p._count;
    return sum;
  }, 0);

  const avgResolutionHours =
    completedJobsWithTiming.length > 0
      ? completedJobsWithTiming.reduce((sum, j) => {
          return sum + (j.completedAt!.getTime() - j.startedAt!.getTime());
        }, 0) /
        completedJobsWithTiming.length /
        (1000 * 60 * 60)
      : 0;

  const avgRating =
    recentFeedback.length > 0
      ? recentFeedback.reduce((sum, f) => sum + f.rating, 0) / recentFeedback.length
      : 0;

  const priorityBreakdown = requestsByPriority.map((p) => `${p.priority}: ${p._count}`).join(', ');
  const statusBreakdown = requestsByStatus.map((s) => `${s.status}: ${s._count}`).join(', ');
  const categoryBreakdown = requestsByCategory.map((c) => `${c.category}: ${c._count}`).join(', ');
  const jobStatusBreakdown = jobsByStatus.map((s) => `${s.status}: ${s._count}`).join(', ');

  return [
    `ORGANIZATION DATA SUMMARY (as of ${now.toISOString().split('T')[0]}):`,
    '',
    `Service Requests: ${totalRequests} total, ${requestsLast30d} in last 30 days`,
    `  Priority: ${priorityBreakdown || 'none'}`,
    `  Status: ${statusBreakdown || 'none'}`,
    `  Categories: ${categoryBreakdown || 'none'}`,
    `  Urgent/Critical: ${urgentCount}`,
    '',
    `Jobs: ${totalJobs} total`,
    `  Status: ${jobStatusBreakdown || 'none'}`,
    `  Completed: ${completedCount}, Pending: ${pendingCount}, In Progress: ${inProgressCount}`,
    `  Avg resolution time: ${Math.round(avgResolutionHours * 10) / 10} hours`,
    '',
    `Technicians: ${totalTechnicians} total, ${activeTechnicians} currently available`,
    `Customers: ${totalCustomers}`,
    `Avg customer rating: ${avgRating > 0 ? `${Math.round(avgRating * 10) / 10}/5` : 'no feedback yet'}`,
  ].join('\n');
}
