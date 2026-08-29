import { z } from 'zod';
import { NextResponse } from 'next/server';
import { defineRoute } from '@/lib/api/handler';
import { successResponse } from '@/lib/api/response';
import { withSecureHeaders, applyHsts } from '@/lib/security/headers';
import { requestActorInfo } from '@/lib/security/request-info';
import { requireViewerCan } from '@/lib/auth/context';
import { prisma } from '@/lib/db';
import { serverEnv } from '@/lib/env/server';
import { analyseComplaint } from '@/lib/ai/workflows';
import { ComplaintAnalysisInputSchema } from '@/lib/ai/schemas';

export const POST = defineRoute(
  { params: z.object({ id: z.string().min(1) }), body: ComplaintAnalysisInputSchema },
  async ({ body, requestId, request, params }) => {
    const viewer = await requireViewerCan('request:triage');
    const actor = requestActorInfo({ headers: request.headers });

    const serviceRequest = await prisma.serviceRequest.findFirst({
      where: { id: params.id, organizationId: viewer.organizationId },
      select: { id: true },
    });

    if (!serviceRequest) {
      const response = NextResponse.json({ error: { code: 'NOT_FOUND', message: 'Request not found.' } }, { status: 404 });
      response.headers.set('x-request-id', requestId);
      return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
    }

    if (!serverEnv.features.ai) {
      const response = NextResponse.json(
        { error: { code: 'DEPENDENCY_UNAVAILABLE', message: 'AI analysis is not configured.' } },
        { status: 503 },
      );
      response.headers.set('x-request-id', requestId);
      return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
    }

    const input = body as z.infer<typeof ComplaintAnalysisInputSchema>;

    try {
      const { output, analysisId } = await analyseComplaint(input, viewer.organizationId, serviceRequest.id, {
        userId: viewer.id,
        role: viewer.role,
        label: viewer.name,
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
        requestId,
      });

      const response = successResponse({ analysisId, output });
      response.headers.set('x-request-id', requestId);
      return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Analysis failed.';
      const response = NextResponse.json(
        { error: { code: 'DEPENDENCY_UNAVAILABLE', message } },
        { status: 503 },
      );
      response.headers.set('x-request-id', requestId);
      return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
    }
  },
);
