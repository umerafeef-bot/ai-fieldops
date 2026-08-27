import { NextResponse } from 'next/server';
import { defineRoute } from '@/lib/api/handler';
import { successResponse } from '@/lib/api/response';
import { withSecureHeaders, applyHsts } from '@/lib/security/headers';
import { requestActorInfo } from '@/lib/security/request-info';
import {
  revokeSession,
  getActiveSession,
} from '@/lib/auth/context';
import { clearSessionCookie } from '@/lib/auth/cookies';
import { writeAuditLog, actorFromViewer } from '@/lib/security/audit';
import { serverEnv } from '@/lib/env/server';

export const POST = defineRoute({}, async ({ requestId, request }) => {
  const session = await getActiveSession();
  if (!session) {
    const response = NextResponse.json({ error: { code: 'UNAUTHENTICATED', message: 'Sign in to continue.' } }, { status: 401 });
    response.headers.set('x-request-id', requestId);
    return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
  }

  const actor = requestActorInfo({ headers: request.headers });
  const viewer = session.viewer;

  await revokeSession(session.id);
  await writeAuditLog({
    action: 'auth.sign_out',
    actor: actorFromViewer(viewer),
    entityType: 'User',
    entityId: viewer.id,
    organizationId: viewer.organizationId,
    summary: 'Signed out',
    requestId,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
  });

  clearSessionCookie();

  const response = successResponse({ signedOut: true });
  response.headers.set('x-request-id', requestId);
  return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
});
