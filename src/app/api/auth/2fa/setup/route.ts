import { NextResponse } from 'next/server';
import { defineRoute } from '@/lib/api/handler';
import { successResponse } from '@/lib/api/response';
import { withSecureHeaders, applyHsts } from '@/lib/security/headers';
import { requestActorInfo } from '@/lib/security/request-info';
import { requireViewer } from '@/lib/auth/context';
import { beginTwoFactorEnrolment } from '@/lib/auth/two-factor';
import { writeAuditLog, actorFromViewer } from '@/lib/security/audit';
import { serverEnv } from '@/lib/env/server';

export const POST = defineRoute({}, async ({ requestId, request }) => {
  const viewer = await requireViewer();
  const actor = requestActorInfo({ headers: request.headers });

  const result = await beginTwoFactorEnrolment({ id: viewer.id, email: viewer.email });

  if (result.status === 'rejected') {
    const response = NextResponse.json(
      { error: { code: 'CONFLICT', message: 'Two-factor authentication is already enabled.' } },
      { status: 409 },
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
    summary: 'Two-factor enrolment started',
    requestId,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
  });

  const response = NextResponse.json({ enrolment: result.enrolment });
  response.headers.set('x-request-id', requestId);
  return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
});
