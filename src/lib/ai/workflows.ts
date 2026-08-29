import type { Prisma, UserRole } from '@prisma/client';
import { prisma } from '@/lib/db';
import { logger } from '@/lib/logger';
import { serverEnv } from '@/lib/env/server';
import { writeAuditLog, actorFromViewer, SYSTEM_ACTOR } from '@/lib/security/audit';
import { requestActorInfo } from '@/lib/security/request-info';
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

  try {
    const output = await runBusinessAnalyst(input);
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
