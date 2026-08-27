import { z } from 'zod';
import { NextResponse } from 'next/server';
import { defineRoute } from '@/lib/api/handler';
import { successResponse } from '@/lib/api/response';
import { withSecureHeaders, applyHsts } from '@/lib/security/headers';
import { requestActorInfo } from '@/lib/security/request-info';
import { consumeVerificationToken } from '@/lib/auth/verification-tokens';
import { prisma } from '@/lib/db';
import { writeAuditLog } from '@/lib/security/audit';
import { serverEnv } from '@/lib/env/server';

export const POST = defineRoute(
  { body: z.object({ token: z.string().min(1).max(256) }) },
  async ({ body, requestId, request }) => {
    const actor = requestActorInfo({ headers: request.headers });
    const result = await consumeVerificationToken(body.token, 'EMAIL_VERIFICATION');

    if (result.status === 'rejected') {
      const response = NextResponse.json(
        { error: { code: 'VALIDATION_FAILED', message: 'This link is not valid or has expired.' } },
        { status: 400 },
      );
      response.headers.set('x-request-id', requestId);
      return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
    }

    const user = await prisma.user.findUnique({
      where: { id: result.userId },
      select: { id: true, emailVerifiedAt: true, organizationId: true, email: true },
    });

    if (!user || user.emailVerifiedAt !== null) {
      const response = NextResponse.json(
        { error: { code: 'VALIDATION_FAILED', message: 'This email is already verified.' } },
        { status: 400 },
      );
      response.headers.set('x-request-id', requestId);
      return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { emailVerifiedAt: new Date() },
    });

    await writeAuditLog({
      action: 'auth.email.verified',
      actor: { userId: user.id, label: user.email },
      entityType: 'User',
      entityId: user.id,
      organizationId: user.organizationId,
      summary: 'Email verified',
      requestId,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    });

    const response = successResponse({ verified: true });
    response.headers.set('x-request-id', requestId);
    return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
  },
);
