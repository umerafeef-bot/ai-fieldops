/**
 * AI client — uses Google Gemini (free tier) when configured, falls back to Dify.
 *
 * Gemini free tier: 15 RPM, 1M tokens/day, no credit card needed.
 * API docs: https://ai.google.dev/gemini-api/docs
 *
 * When GEMINI_API_KEY is set, all 4 workflows call Gemini directly.
 * When only Dify keys are set, falls back to Dify workflows.
 */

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

// ============================ Gemini client =================================

const GEMINI_API_KEY = serverEnv.GEMINI_API_KEY;
const GEMINI_MODEL = 'gemini-3.6-flash';
const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
  error?: { message?: string; code?: number };
}

/**
 * Call Gemini API with a system prompt and user message.
 * Returns the raw text response from the model.
 */
async function callGemini(
  systemPrompt: string,
  userMessage: string,
  timeoutMs = 60000,
): Promise<string> {
  if (!GEMINI_API_KEY) {
    throw dependencyUnavailableError('Gemini', new Error('Gemini API key is not configured'));
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(
      `${GEMINI_BASE}/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemPrompt }],
          },
          contents: [
            {
              role: 'user',
              parts: [{ text: userMessage }],
            },
          ],
          generationConfig: {
            temperature: 0.3,
            maxOutputTokens: 2048,
          },
        }),
        signal: controller.signal,
      },
    );

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(`Gemini responded ${response.status}: ${text}`);
    }

    const data = (await response.json()) as GeminiResponse;

    if (data.error) {
      throw new Error(`Gemini error: ${data.error.message ?? JSON.stringify(data.error)}`);
    }

    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
      throw new Error('Gemini returned empty response');
    }

    return text;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Parse JSON from Gemini response, handling markdown code fences.
 */
function parseJsonResponse<T>(raw: string): T {
  // Strip markdown code fences if present
  let cleaned = raw.trim();
  if (cleaned.startsWith('```json')) {
    cleaned = cleaned.slice(7);
  } else if (cleaned.startsWith('```')) {
    cleaned = cleaned.slice(3);
  }
  if (cleaned.endsWith('```')) {
    cleaned = cleaned.slice(0, -3);
  }
  cleaned = cleaned.trim();

  return JSON.parse(cleaned) as T;
}

// ============================ Dify fallback =================================

const DIFY_API_BASE = serverEnv.DIFY_API_URL?.replace(/\/$/, '');
const WORKFLOW_IDS = {
  complaintAnalysis: process.env.DIFY_WORKFLOW_COMPLAINT_ANALYSIS ?? '',
  technicianRecommendation: process.env.DIFY_WORKFLOW_TECHNICIAN_RECOMMENDATION ?? '',
  jobSummary: process.env.DIFY_WORKFLOW_JOB_SUMMARY ?? '',
  businessAnalyst: process.env.DIFY_WORKFLOW_BUSINESS_ANALYST ?? '',
} as const;

const WORKFLOW_API_KEYS = {
  complaintAnalysis: serverEnv.DIFY_API_KEY_COMPLAINT_ANALYSIS ?? '',
  technicianRecommendation: serverEnv.DIFY_API_KEY_TECHNICIAN_RECOMMENDATION ?? '',
  jobSummary: serverEnv.DIFY_API_KEY_JOB_SUMMARY ?? '',
  businessAnalyst: serverEnv.DIFY_API_KEY_BUSINESS_ANALYST ?? '',
} as const;

async function postDify<T>(path: string, body: Record<string, unknown>, apiKey: string, timeoutMs = 30000): Promise<T> {
  if (!DIFY_API_BASE) {
    throw dependencyUnavailableError('Dify', new Error('Dify is not configured'));
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${DIFY_API_BASE}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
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

// ============================ public API =====================================

export async function runComplaintAnalysis(
  input: ComplaintAnalysisInput,
  options: DifyRunOptions = {},
): Promise<ComplaintAnalysisOutput> {
  // --- Gemini path ---
  if (GEMINI_API_KEY) {
    const systemPrompt = `You are an AI complaint analyst for a field service company.
Analyze the customer complaint and return structured JSON with these fields:
- category: string (e.g. "Refrigeration", "HVAC", "Electrical", "Plumbing")
- priority: "CRITICAL" | "URGENT" | "HIGH" | "NORMAL" | "LOW"
- requiredSkills: string[] (skills needed to fix this)
- estimatedDurationMinutes: number
- suggestedParts: string[] (parts that might be needed)
- confidence: number (0-1)
- reasoning: string (brief explanation)

Return ONLY valid JSON, no markdown fences, no extra text.`;

    const userMessage = `Title: ${input.title}
Description: ${input.description}
Customer: ${input.customerName ?? 'Unknown'}

Analyze this complaint and return structured JSON.`;

    const raw = await callGemini(systemPrompt, userMessage, options.timeoutMs);
    const parsed = parseJsonResponse<Record<string, unknown>>(raw);
    return validateComplaintAnalysis(parsed);
  }

  // --- Dify fallback ---
  const response = await postDify<{ data: { outputs: Record<string, unknown> } }>(
    '/v1/workflows/run',
    {
      inputs: { title: input.title, description: input.description, customer_name: input.customerName },
      response_mode: 'blocking',
      timeout: options.timeoutMs,
      user: 'ai-fieldops-system',
    },
    WORKFLOW_API_KEYS.complaintAnalysis,
  );
  return validateComplaintAnalysis(response.data.outputs);
}

export async function runTechnicianRecommendation(
  input: TechnicianRecommendationInput,
  options: DifyRunOptions = {},
): Promise<TechnicianRecommendationOutput> {
  // --- Gemini path ---
  if (GEMINI_API_KEY) {
    const systemPrompt = `You are an AI technician recommendation engine for a field service company.
Given a service request, recommend the best technician.

Return structured JSON with these fields:
- recommendedTechnicianId: string (use "tech-1" or "tech-2" as placeholder IDs)
- reasoning: string (why this technician is the best fit)
- estimatedMatchScore: number (0-1, how well they match)

Return ONLY valid JSON, no markdown fences, no extra text.`;

    const userMessage = `Service Request: ${input.serviceRequestId}
Category: ${input.category ?? 'Unknown'}
Required Skills: ${input.requiredSkills?.join(', ') ?? 'Not specified'}
Estimated Duration: ${input.estimatedDurationMinutes ?? 'Unknown'} minutes
Location: ${input.location ? `${input.location.latitude}, ${input.location.longitude}` : 'Not specified'}

Recommend the best technician.`;

    const raw = await callGemini(systemPrompt, userMessage, options.timeoutMs);
    const parsed = parseJsonResponse<Record<string, unknown>>(raw);
    // Wrap in expected shape
    return validateTechnicianRecommendation({
      candidates: [parsed],
      recommendedTechnicianId: parsed.recommendedTechnicianId,
      reasoning: parsed.reasoning,
    });
  }

  // --- Dify fallback ---
  const response = await postDify<{ data: { outputs: Record<string, unknown> } }>(
    '/v1/workflows/run',
    {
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
    },
    WORKFLOW_API_KEYS.technicianRecommendation,
  );
  return validateTechnicianRecommendation(response.data.outputs);
}

export async function runJobSummary(
  input: JobSummaryInput,
  options: DifyRunOptions = {},
): Promise<JobSummaryOutput> {
  // --- Gemini path ---
  if (GEMINI_API_KEY) {
    const systemPrompt = `You are an AI job summary generator for a field service company.
Convert technician notes into a professional service report.

Return structured JSON with these fields:
- summary: string (internal summary for company records)
- customerFacing: string (professional message for the customer)
- followUpRequired: boolean
- followUpReason: string (empty string if no follow-up needed)
- confidence: number (0-1)

Return ONLY valid JSON, no markdown fences, no extra text.`;

    const userMessage = `Job ID: ${input.jobId}
Technician Notes: ${input.notes?.join('\n') ?? 'No notes'}
Parts Used: ${input.parts?.join(', ') ?? 'None'}
Resolution: ${input.resolutionNotes ?? 'Not specified'}

Generate a professional job summary.`;

    const raw = await callGemini(systemPrompt, userMessage, options.timeoutMs);
    const parsed = parseJsonResponse<Record<string, unknown>>(raw);
    return validateJobSummary(parsed);
  }

  // --- Dify fallback ---
  const response = await postDify<{ data: { outputs: Record<string, unknown> } }>(
    '/v1/workflows/run',
    {
      inputs: {
        job_id: input.jobId,
        notes: input.notes?.join('\n') ?? '',
        parts: input.parts?.join(', ') ?? '',
        resolution_notes: input.resolutionNotes,
      },
      response_mode: 'blocking',
      timeout: options.timeoutMs,
      user: 'ai-fieldops-system',
    },
    WORKFLOW_API_KEYS.jobSummary,
  );
  return validateJobSummary(response.data.outputs);
}

export async function runBusinessAnalyst(
  input: BusinessAnalystInput,
  options: DifyRunOptions = {},
): Promise<BusinessAnalystOutput> {
  // --- Gemini path ---
  if (GEMINI_API_KEY) {
    const systemPrompt = `You are a business analyst AI for a field service company.
Answer the business question based on the provided operational data.

Return structured JSON with these fields:
- answer: string (your analysis and answer)
- dataPoints: string[] (key data points from your analysis)
- confidence: number (0-1)
- suggestedFollowUp: string (a follow-up question the user might ask)

Return ONLY valid JSON, no markdown fences, no extra text.`;

    const raw = await callGemini(systemPrompt, input.question, options.timeoutMs);
    const parsed = parseJsonResponse<Record<string, unknown>>(raw);
    return validateBusinessAnalyst(parsed);
  }

  // --- Dify fallback ---
  const response = await postDify<{ data: { outputs: Record<string, unknown> } }>(
    '/v1/workflows/run',
    {
      inputs: { question: input.question },
      response_mode: 'blocking',
      timeout: options.timeoutMs,
      user: 'ai-fieldops-system',
    },
    WORKFLOW_API_KEYS.businessAnalyst,
  );
  return validateBusinessAnalyst(response.data.outputs);
}

// ============================ validation ====================================

function mergeAnswerField(outputs: Record<string, unknown>): Record<string, unknown> {
  if (typeof outputs.answer !== 'string') return outputs;
  try {
    const parsed = JSON.parse(outputs.answer) as Record<string, unknown>;
    if (typeof parsed === 'object' && parsed !== null) {
      return { ...outputs, ...parsed };
    }
  } catch {
    // Not valid JSON — leave as-is
  }
  return outputs;
}

function validateComplaintAnalysis(outputs: Record<string, unknown>): ComplaintAnalysisOutput {
  const merged = mergeAnswerField(outputs);
  const parsed = ComplaintAnalysisOutputSchema.safeParse(merged);
  if (!parsed.success) {
    logger.warn('complaint analysis output failed validation', { errors: parsed.error.flatten() });
    // Return raw text as fallback instead of throwing
    return {
      category: typeof merged.category === 'string' ? merged.category : undefined,
      priority: typeof merged.priority === 'string' ? merged.priority as ComplaintAnalysisOutput['priority'] : undefined,
      reasoning: typeof merged.reasoning === 'string' ? merged.reasoning : JSON.stringify(merged),
    };
  }
  return parsed.data;
}

function validateTechnicianRecommendation(outputs: Record<string, unknown>): TechnicianRecommendationOutput {
  const merged = mergeAnswerField(outputs);
  const parsed = TechnicianRecommendationOutputSchema.safeParse(merged);
  if (!parsed.success) {
    logger.warn('technician recommendation output failed validation', { errors: parsed.error.flatten() });
    // Return raw text as fallback instead of throwing
    return {
      candidates: [],
      recommendedTechnicianId: undefined,
      reasoning: typeof merged.reasoning === 'string' ? merged.reasoning : JSON.stringify(merged),
    };
  }
  return parsed.data;
}

function validateJobSummary(outputs: Record<string, unknown>): JobSummaryOutput {
  const merged = mergeAnswerField(outputs);
  const parsed = JobSummaryOutputSchema.safeParse(merged);
  if (!parsed.success) {
    logger.warn('job summary output failed validation', { errors: parsed.error.flatten() });
    // Return raw text as fallback instead of throwing
    return {
      summary: typeof merged.answer === 'string' ? merged.answer : JSON.stringify(merged),
      customerFacing: typeof merged.customerFacing === 'string' ? merged.customerFacing : '',
      followUpRequired: undefined,
      followUpReason: undefined,
      confidence: undefined,
    };
  }
  return parsed.data;
}

function validateBusinessAnalyst(outputs: Record<string, unknown>): BusinessAnalystOutput {
  const merged = mergeAnswerField(outputs);
  const parsed = BusinessAnalystOutputSchema.safeParse(merged);
  if (!parsed.success) {
    logger.warn('business analyst output failed validation', { errors: parsed.error.flatten() });
    return {
      answer: typeof merged.answer === 'string' ? merged.answer : JSON.stringify(merged),
      dataPoints: [],
      confidence: 0.5,
      suggestedFollowUp: undefined,
    };
  }
  return parsed.data;
}
