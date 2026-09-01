import { z } from 'zod';

// ============================ complaint analysis ===========================

export const ComplaintAnalysisInputSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().min(1).max(4000),
  customerName: z.string().optional(),
  category: z.string().optional(),
  priority: z
    .enum(['CRITICAL', 'URGENT', 'HIGH', 'NORMAL', 'LOW'])
    .optional(),
  estimatedDurationMinutes: z.number().int().positive().optional(),
  suggestedParts: z.array(z.string()).optional(),
  requiredSkills: z.array(z.string()).optional(),
});

export type ComplaintAnalysisInput = z.infer<typeof ComplaintAnalysisInputSchema>;

export const ComplaintAnalysisOutputSchema = z.object({
  category: z.string().optional(),
  priority: z.enum(['CRITICAL', 'URGENT', 'HIGH', 'NORMAL', 'LOW']).optional(),
  requiredSkills: z.array(z.string()).optional(),
  estimatedDurationMinutes: z.number().int().positive().optional(),
  suggestedParts: z.array(z.string()).optional(),
  confidence: z.number().min(0).max(1).optional(),
  reasoning: z.string().optional(),
}).passthrough();

export type ComplaintAnalysisOutput = z.infer<typeof ComplaintAnalysisOutputSchema>;

// ============================ technician recommendation =====================

export const TechnicianRecommendationInputSchema = z.object({
  serviceRequestId: z.string().min(1),
  category: z.string().optional(),
  requiredSkills: z.array(z.string()).optional(),
  estimatedDurationMinutes: z.number().int().positive().optional(),
  location: z
    .object({
      latitude: z.number(),
      longitude: z.number(),
    })
    .optional(),
});

export type TechnicianRecommendationInput = z.infer<typeof TechnicianRecommendationInputSchema>;

export const TechnicianRecommendationOutputSchema = z.object({
  candidates: z.array(
    z.object({
      technicianId: z.string(),
      rank: z.number().int().min(1),
      score: z.number().min(0).max(1),
      reasons: z.array(z.string()),
    }),
  ).optional().default([]),
  recommendedTechnicianId: z.string().optional(),
  reasoning: z.string().optional(),
  answer: z.string().optional(),
  estimatedMatchScore: z.number().optional(),
}).passthrough();

export type TechnicianRecommendationOutput = z.infer<typeof TechnicianRecommendationOutputSchema>;

// ============================ job summary ==================================

export const JobSummaryInputSchema = z.object({
  jobId: z.string().min(1),
  notes: z.array(z.string()).optional(),
  parts: z.array(z.string()).optional(),
  resolutionNotes: z.string().optional(),
});

export type JobSummaryInput = z.infer<typeof JobSummaryInputSchema>;

export const JobSummaryOutputSchema = z.object({
  summary: z.string().optional(),
  customerFacing: z.string().optional(),
  followUpRequired: z.boolean().optional(),
  followUpReason: z.string().optional(),
  confidence: z.number().min(0).max(1).optional(),
}).passthrough();

export type JobSummaryOutput = z.infer<typeof JobSummaryOutputSchema>;

// ============================ business analyst =============================

export const BusinessAnalystInputSchema = z.object({
  question: z.string().min(1).max(1000),
  context: z
    .object({
      dateRange: z
        .object({
          from: z.string().datetime(),
          to: z.string().datetime(),
        })
        .optional(),
      priority: z
        .enum(['CRITICAL', 'URGENT', 'HIGH', 'NORMAL', 'LOW'])
        .optional(),
      technicianId: z.string().optional(),
    })
    .optional(),
  dataContext: z.string().optional(),
});

export type BusinessAnalystInput = z.infer<typeof BusinessAnalystInputSchema>;

export const BusinessAnalystOutputSchema = z.object({
  answer: z.string().optional(),
  dataPoints: z.array(z.string()).optional(),
  confidence: z.number().min(0).max(1).optional(),
  suggestedFollowUp: z.string().optional(),
}).passthrough();

export type BusinessAnalystOutput = z.infer<typeof BusinessAnalystOutputSchema>;
