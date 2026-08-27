import { NextResponse } from 'next/server';
import { defineRoute } from '@/lib/api/handler';
import { successResponse } from '@/lib/api/response';
import { withSecureHeaders, applyHsts } from '@/lib/security/headers';
import { requestActorInfo } from '@/lib/security/request-info';
import { getActiveSession } from '@/lib/auth/context';
import { elevateSession } from '@/lib/auth/session';
import { setSessionCookie } from '@/lib/auth/cookies';
import { verifySecondFactor } from '@/lib/auth/two-factor';
import { recordSuccessfulLogin } from '@/lib/auth/lockout';
import { prisma } from '@/lib/db';
import { writeAuditLog } from '@/lib/security/audit';
import { serverEnv } from '@/lib/env/server';
import { z } from 'zod';

export const POST = defineRoute(
  { body: z.object({ code: z.string().min(1).max(64) }) },
  async ({ body, requestId, request }) => {
    const session = await getActiveSession();
    if (!session || session.twoFactorEnabled || session.twoFactorSatisfied) {
      const response = NextResponse.json(
        { error: { code: 'UNAUTHENTICATED', message: 'Sign in to continue.' } },
        { status: 401 },
      );
      response.headers.set('x-request-id', requestId);
      return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
    }

    const actor = requestActorInfo({ headers: request.headers });
    const result = await verifySecondFactor(session.userId, body.code);

    if (result.status !== 'ok' || result.method !== 'recovery-code') {
      await writeAuditLog({
        action: 'auth.recovery_code.used',
        actor: { userId: session.userId },
        entityType: 'User',
        entityId: session.userId,
        summary: result.status === 'ok' ? 'Recovery code accepted as TOTP' : 'Invalid recovery code',
        requestId,
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      });

      const response = NextResponse.json(
        { error: { code: 'VALIDATION_FAILED', message: 'Invalid recovery code.' } },
        { status: 400 },
      );
      response.headers.set('x-request-id', requestId);
      return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
    }

    const elevated: { token: string; maxAgeSeconds: number } | null = await elevateSession(session.id);
    if (!elevated) {
      const response = NextResponse.json(
        { error: { code: 'UNAUTHENTICATED', message: 'Session expired. Sign in again.' } },
        { status: 401 },
      );
      response.headers.set('x-request-id', requestId);
      return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
    }

    await recordSuccessfulLogin(session.userId);

    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      select: { id: true, organizationId: true, organization: { select: { name: true } }, name: true, email: true, role: true },
    });

    await writeAuditLog({
      action: 'auth.sign_in.succeeded',
      actor: { userId: session.userId, role: user?.role, label: user?.email },
      entityType: 'User',
      entityId: session.userId,
      organizationId: user?.organizationId,
      summary: 'Signed in with recovery code',
      requestId,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    });

    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    setSessionCookie(elevated.token, elevated.maxAgeSeconds);

    const viewer = user
      ? {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          organizationId: user.organizationId,
          organizationName: user.organization.name,
        }
      : session.viewer;

    const response = successResponse({ session: { ...elevated, viewer }, token: elevated.token });
    response.headers.set('x-request-id', requestId);
    return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
  },
);
