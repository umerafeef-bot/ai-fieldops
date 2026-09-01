import { serverEnv } from '@/lib/env/server';
import { logger } from '@/lib/logger';
import { dependencyUnavailableError } from '@/lib/errors';
import type { ComplaintAnalysisInput, ComplaintAnalysisOutput } from './schemas';
import type { TechnicianRecommendationInput, TechnicianRecommendationOutput } from './schemas';
import type { JobSummaryInput, JobSummaryOutput } from './schemas';
import type { BusinessAnalystInput, BusinessAnalystOutput } from './schemas';
import { ComplaintAnalysisOutputSchema } from './schemas';
import { TechnicianRecommendationOutputSchema } from './schemas';
import { JobSummaryOutputSchema } from './schemas';
import { BusinessAnalystOutputSchema } from './schemas';

// ============================ types =========================================

export interface DifyRunOptions {
  readonly timeoutMs?: number;
}

// ============================ client ========================================

const DIFY_API_BASE = serverEnv.DIFY_API_URL?.replace(/\/$/, '');
const _DIFY_API_KEY = serverEnv.DIFY_API_KEY;

function assertConfigured(): void {
  if (!DIFY_API_BASE) {
    throw dependencyUnavailableError('Dify', new Error('Dify is not configured'));
  }
}

async function post<T>(path: string, body: Record<string, unknown>, apiKey: string, timeoutMs = 30000): Promise<T> {
  assertConfigured();

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${DIFY_API_BASE}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(`Dify responded ${response.status}: ${text}`);
    }

    return (await response.json()) as T;
  } finally {
    clearTimeout(timeout);
  }
}

// ============================ workflow ids ==================================

const WORKFLOW_IDS = {
  complaintAnalysis: process.env.DIFY_WORKFLOW_COMPLAINT_ANALYSIS ?? '',
  technicianRecommendation: process.env.DIFY_WORKFLOW_TECHNICIAN_RECOMMENDATION ?? '',
  jobSummary: process.env.DIFY_WORKFLOW_JOB_SUMMARY ?? '',
  businessAnalyst: process.env.DIFY_WORKFLOW_BUSINESS_ANALYST ?? '',
} as const;

/** Per-workflow API keys - each Udify/Dify app has its own key. */
const WORKFLOW_API_KEYS = {
  complaintAnalysis: serverEnv.DIFY_API_KEY_COMPLAINT_ANALYSIS ?? '',
  technicianRecommendation: serverEnv.DIFY_API_KEY_TECHNICIAN_RECOMMENDATION ?? '',
  jobSummary: serverEnv.DIFY_API_KEY_JOB_SUMMARY ?? '',
  businessAnalyst: serverEnv.DIFY_API_KEY_BUSINESS_ANALYST ?? '',
} as const;

function assertWorkflowConfigured(name: keyof typeof WORKFLOW_IDS): void {
  if (!WORKFLOW_IDS[name]) {
    throw dependencyUnavailableError(
      'Dify',
      new Error(`Dify workflow id not configured for ${name}`),
    );
  }
}

// ============================ public API =====================================

export async function runComplaintAnalysis(
  input: ComplaintAnalysisInput,
  options: DifyRunOptions = {},
): Promise<ComplaintAnalysisOutput> {
  assertWorkflowConfigured('complaintAnalysis');

  const response = await post<{
    data: { outputs: Record<string, unknown> };
  }>(`/v1/workflows/run`, {
    inputs: {
      title: input.title,
      description: input.description,
      customer_name: input.customerName,
    },
    response_mode: 'blocking',
    timeout: options.timeoutMs,
    user: 'ai-fieldops-system',
  }, WORKFLOW_API_KEYS.complaintAnalysis);

  return validateComplaintAnalysis(response.data.outputs);
}

export async function runTechnicianRecommendation(
  input: TechnicianRecommendationInput,
  options: DifyRunOptions = {},
): Promise<TechnicianRecommendationOutput> {
  assertWorkflowConfigured('technicianRecommendation');

  const response = await post<{
    data: { outputs: Record<string, unknown> };
  }>(`/v1/workflows/run`, {
    inputs: {
      service_request_id: input.serviceRequestId,
      category: input.category,
      required_skills: input.requiredSkills?.join(', ') ?? '',
      estimated_duration_minutes: input.estimatedDurationMinutes,
      location: input.location,
    },
    response_mode: 'blocking',
    timeout: options.timeoutMs,
    user: 'ai-fieldops-system',
  }, WORKFLOW_API_KEYS.technicianRecommendation);

  return validateTechnicianRecommendation(response.data.outputs);
}

export async function runJobSummary(
  input: JobSummaryInput,
  options: DifyRunOptions = {},
): Promise<JobSummaryOutput> {
  assertWorkflowConfigured('jobSummary');

  const response = await post<{
    data: { outputs: Record<string, unknown> };
  }>(`/v1/workflows/run`, {
    inputs: {
      job_id: input.jobId,
      notes: input.notes?.join('\n') ?? '',
      parts: input.parts?.join(', ') ?? '',
      resolution_notes: input.resolutionNotes,
    },
    response_mode: 'blocking',
    timeout: options.timeoutMs,
    user: 'ai-fieldops-system',
  }, WORKFLOW_API_KEYS.jobSummary);

  return validateJobSummary(response.data.outputs);
}

export async function runBusinessAnalyst(
  input: BusinessAnalystInput,
  options: DifyRunOptions = {},
): Promise<BusinessAnalystOutput> {
  assertWorkflowConfigured('businessAnalyst');

  const response = await post<{
    data: { outputs: Record<string, unknown> };
  }>(`/v1/workflows/run`, {
    inputs: {
      question: input.question,
    },
    response_mode: 'blocking',
    timeout: options.timeoutMs,
    user: 'ai-fieldops-system',
  }, WORKFLOW_API_KEYS.businessAnalyst);

  return validateBusinessAnalyst(response.data.outputs);
}

// ============================ validation ====================================

/**
 * Dify workflows typically return LLM output wrapped as a JSON string in the
 * `answer` field. This helper merges parsed answer fields into the raw outputs
 * so downstream Zod validation sees structured data.
 */
function mergeAnswerField(outputs: Record<string, unknown>): Record<string, unknown> {
  if (typeof outputs.answer !== 'string') return outputs;

  try {
    const parsed = JSON.parse(outputs.answer) as Record<string, unknown>;
    if (typeof parsed === 'object' && parsed !== null) {
      // Merge: structured fields from parsed answer override the raw outputs,
      // but keep any existing structured fields that weren't in the answer.
      return { ...outputs, ...parsed };
    }
  } catch {
    // Not valid JSON — leave outputs as-is for fallback display.
  }
  return outputs;
}

function validateComplaintAnalysis(outputs: Record<string, unknown>): ComplaintAnalysisOutput {
  const merged = mergeAnswerField(outputs);
  const parsed = ComplaintAnalysisOutputSchema.safeParse(merged);
  if (!parsed.success) {
    logger.warn('complaint analysis output failed validation', { errors: parsed.error.flatten() });
    throw dependencyUnavailableError('Dify', new Error('AI output failed validation'));
  }
  return parsed.data;
}

function validateTechnicianRecommendation(outputs: Record<string, unknown>): TechnicianRecommendationOutput {
  const merged = mergeAnswerField(outputs);
  const parsed = TechnicianRecommendationOutputSchema.safeParse(merged);
  if (!parsed.success) {
    logger.warn('technician recommendation output failed validation', { errors: parsed.error.flatten() });
    throw dependencyUnavailableError('Dify', new Error('AI output failed validation'));
  }
  return parsed.data;
}

function validateJobSummary(outputs: Record<string, unknown>): JobSummaryOutput {
  const merged = mergeAnswerField(outputs);
  const parsed = JobSummaryOutputSchema.safeParse(merged);
  if (!parsed.success) {
    logger.warn('job summary output failed validation', { errors: parsed.error.flatten() });
    throw dependencyUnavailableError('Dify', new Error('AI output failed validation'));
  }
  return parsed.data;
}

function validateBusinessAnalyst(outputs: Record<string, unknown>): BusinessAnalystOutput {
  const merged = mergeAnswerField(outputs);
  const parsed = BusinessAnalystOutputSchema.safeParse(merged);
  if (!parsed.success) {
    logger.warn('business analyst output failed validation', { errors: parsed.error.flatten() });
    throw dependencyUnavailableError('Dify', new Error('AI output failed validation'));
  }
  return parsed.data;
}
