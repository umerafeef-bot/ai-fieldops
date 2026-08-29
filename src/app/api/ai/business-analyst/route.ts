import { z } from 'zod';
import { NextResponse } from 'next/server';
import { defineRoute } from '@/lib/api/handler';
import { successResponse } from '@/lib/api/response';
import { withSecureHeaders, applyHsts } from '@/lib/security/headers';
import { requestActorInfo } from '@/lib/security/request-info';
import { requireViewerCan } from '@/lib/auth/context';
import { prisma } from '@/lib/db';
import { serverEnv } from '@/lib/env/server';
import { queryBusinessAnalyst } from '@/lib/ai/workflows';
import { BusinessAnalystInputSchema } from '@/lib/ai/schemas';

export const POST = defineRoute(
  { body: BusinessAnalystInputSchema },
  async ({ body, requestId, request }) => {
    const viewer = await requireViewerCan('analytics:read');
    const actor = requestActorInfo({ headers: request.headers });

    if (!serverEnv.features.ai) {
      const response = NextResponse.json(
        { error: { code: 'DEPENDENCY_UNAVAILABLE', message: 'AI business analyst is not configured.' } },
        { status: 503 },
      );
      response.headers.set('x-request-id', requestId);
      return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
    }

    const input = body as z.infer<typeof BusinessAnalystInputSchema>;

    try {
      const { output, analysisId } = await queryBusinessAnalyst(input, viewer.organizationId, {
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
