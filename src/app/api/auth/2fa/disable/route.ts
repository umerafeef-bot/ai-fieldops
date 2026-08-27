import { z } from 'zod';
import { NextResponse } from 'next/server';
import { defineRoute } from '@/lib/api/handler';
import { successResponse } from '@/lib/api/response';
import { withSecureHeaders, applyHsts } from '@/lib/security/headers';
import { requestActorInfo } from '@/lib/security/request-info';
import { requireViewer } from '@/lib/auth/context';
import { verifyPassword } from '@/lib/auth/password';
import { disableTwoFactor } from '@/lib/auth/two-factor';
import { revokeSessionsForUser } from '@/lib/auth/session';
import { prisma } from '@/lib/db';
import { writeAuditLog, actorFromViewer } from '@/lib/security/audit';
import { serverEnv } from '@/lib/env/server';

export const POST = defineRoute(
  { body: z.object({ password: z.string().min(1).max(4000) }) },
  async ({ body, requestId, request }) => {
    const viewer = await requireViewer();
    const actor = requestActorInfo({ headers: request.headers });

    const candidate = await prisma.user.findUnique({
      where: { id: viewer.id },
      select: { passwordHash: true },
    });

    if (!candidate) {
      const response = NextResponse.json(
        { error: { code: 'NOT_FOUND', message: 'Account not found.' } },
        { status: 404 },
      );
      response.headers.set('x-request-id', requestId);
      return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
    }

    const valid = await verifyPassword(body.password, candidate.passwordHash);
    if (!valid) {
      const response = NextResponse.json(
        { error: { code: 'VALIDATION_FAILED', message: 'Incorrect password.' } },
        { status: 400 },
      );
      response.headers.set('x-request-id', requestId);
      return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
    }

    await disableTwoFactor(viewer.id);
    await revokeSessionsForUser(viewer.id);

    await writeAuditLog({
      action: 'auth.two_factor.disabled',
      actor: actorFromViewer(viewer),
      entityType: 'User',
      entityId: viewer.id,
      organizationId: viewer.organizationId,
      summary: 'Two-factor disabled',
      requestId,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    });

    const response = successResponse({ disabled: true });
    response.headers.set('x-request-id', requestId);
    return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
  },
);
