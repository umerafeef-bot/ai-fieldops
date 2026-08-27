import { z } from 'zod';
import { NextResponse } from 'next/server';
import { defineRoute } from '@/lib/api/handler';
import { successResponse } from '@/lib/api/response';
import { withSecureHeaders, applyHsts } from '@/lib/security/headers';
import { requestActorInfo } from '@/lib/security/request-info';
import { consumeVerificationToken } from '@/lib/auth/verification-tokens';
import { hashPassword } from '@/lib/auth/password';
import { prisma } from '@/lib/db';
import { writeAuditLog } from '@/lib/security/audit';
import { serverEnv } from '@/lib/env/server';

export const POST = defineRoute(
  { body: z.object({ token: z.string().min(1).max(256), password: z.string().min(8).max(4000) }) },
  async ({ body, requestId, request }) => {
    const actor = requestActorInfo({ headers: request.headers });
    const result = await consumeVerificationToken(body.token, 'PASSWORD_RESET');

    if (result.status !== 'ok') {
      const response = NextResponse.json(
        { error: { code: 'VALIDATION_FAILED', message: 'This reset link is not valid or has expired.' } },
        { status: 400 },
      );
      response.headers.set('x-request-id', requestId);
      return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
    }

    const passwordHash = await hashPassword(body.password);
    const user = await prisma.user.findUnique({
      where: { id: result.userId },
      select: { id: true, organizationId: true, email: true },
    });

    if (!user) {
      const response = NextResponse.json(
        { error: { code: 'NOT_FOUND', message: 'That account could not be found.' } },
        { status: 404 },
      );
      response.headers.set('x-request-id', requestId);
      return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
    }

    await prisma.$transaction([
      prisma.user.update({ where: { id: user.id }, data: { passwordHash } }),
      prisma.session.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);

    await writeAuditLog({
      action: 'auth.password.reset_completed',
      actor: { userId: user.id, label: user.email },
      entityType: 'User',
      entityId: user.id,
      organizationId: user.organizationId,
      summary: 'Password reset completed',
      requestId,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    });

    const response = successResponse({ reset: true });
    response.headers.set('x-request-id', requestId);
    return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
  },
);
