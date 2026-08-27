import { z } from 'zod';
import { NextResponse } from 'next/server';
import { defineRoute } from '@/lib/api/handler';
import { successResponse } from '@/lib/api/response';
import { withSecureHeaders, applyHsts } from '@/lib/security/headers';
import { requestActorInfo } from '@/lib/security/request-info';
import { requireViewer } from '@/lib/auth/context';
import { confirmTwoFactorEnrolment } from '@/lib/auth/two-factor';
import { writeAuditLog, actorFromViewer } from '@/lib/security/audit';
import { serverEnv } from '@/lib/env/server';

export const POST = defineRoute(
  { body: z.object({ code: z.string().min(1).max(64) }) },
  async ({ body, requestId, request }) => {
    const viewer = await requireViewer();
    const actor = requestActorInfo({ headers: request.headers });

    const result = await confirmTwoFactorEnrolment(viewer.id, body.code);

    if (result.status !== 'ok') {
      const message =
        result.reason === 'invalid-code'
          ? 'Invalid code.'
          : result.reason === 'already-enabled'
            ? 'Two-factor is already enabled.'
            : 'Enrolment was not started.';
      const response = NextResponse.json(
        { error: { code: 'VALIDATION_FAILED', message } },
        { status: 400 },
      );
      response.headers.set('x-request-id', requestId);
      return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
    }

    await writeAuditLog({
      action: 'auth.two_factor.enabled',
      actor: actorFromViewer(viewer),
      entityType: 'User',
      entityId: viewer.id,
      organizationId: viewer.organizationId,
      summary: 'Two-factor enabled',
      requestId,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    });

    const response = successResponse({ recoveryCodes: result.recoveryCodes });
    response.headers.set('x-request-id', requestId);
    return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
  },
);
