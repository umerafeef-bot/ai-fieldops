import { z } from 'zod';
import { NextResponse } from 'next/server';
import { defineRoute } from '@/lib/api/handler';
import { successResponse } from '@/lib/api/response';
import { withSecureHeaders, applyHsts } from '@/lib/security/headers';
import { requestActorInfo } from '@/lib/security/request-info';
import { getViewer, getActiveSession } from '@/lib/auth/context';
import { revokeSession } from '@/lib/auth/context';
import { writeAuditLog, actorFromViewer } from '@/lib/security/audit';
import { serverEnv } from '@/lib/env/server';

export const POST = defineRoute(
  { params: z.object({ sessionId: z.string().min(1) }) },
  async ({ params, requestId, request }) => {
    const viewer = await getViewer();
    if (!viewer) {
      const response = NextResponse.json({ error: { code: 'UNAUTHENTICATED', message: 'Sign in to continue.' } }, { status: 401 });
      response.headers.set('x-request-id', requestId);
      return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
    }

    const session = await getActiveSession();
    if (!session || session.id !== params.sessionId) {
      const response = NextResponse.json({ error: { code: 'FORBIDDEN', message: 'You can only revoke your own active session.' } }, { status: 403 });
      response.headers.set('x-request-id', requestId);
      return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
    }

    const actor = requestActorInfo({ headers: request.headers });
    await revokeSession(session.id);
    await writeAuditLog({
      action: 'auth.session.revoked',
      actor: actorFromViewer(viewer),
      entityType: 'Session',
      entityId: session.id,
      organizationId: viewer.organizationId,
      summary: 'Session revoked by user',
      requestId,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    });

    const response = successResponse({ revoked: true });
    response.headers.set('x-request-id', requestId);
    return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
  },
);
