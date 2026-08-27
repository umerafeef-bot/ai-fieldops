import { z } from 'zod';
import { NextResponse } from 'next/server';
import { defineRoute } from '@/lib/api/handler';
import { successResponse } from '@/lib/api/response';
import { withSecureHeaders, applyHsts } from '@/lib/security/headers';
import { requestActorInfo } from '@/lib/security/request-info';
import { requireViewer } from '@/lib/auth/context';
import { verifyPassword } from '@/lib/auth/password';
import { replaceRecoveryCodes } from '@/lib/auth/recovery-code-store';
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
      select: { passwordHash: true, twoFactorEnabled: true },
    });

    if (!candidate || !candidate.twoFactorEnabled) {
      const response = NextResponse.json(
        { error: { code: 'FORBIDDEN', message: 'Two-factor is not enabled.' } },
        { status: 403 },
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

    const codes = await replaceRecoveryCodes(viewer.id);

    await writeAuditLog({
      action: 'auth.recovery_codes.regenerated',
      actor: actorFromViewer(viewer),
      entityType: 'User',
      entityId: viewer.id,
      organizationId: viewer.organizationId,
      summary: 'Recovery codes regenerated',
      requestId,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    });

    const response = successResponse({ recoveryCodes: codes });
    response.headers.set('x-request-id', requestId);
    return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
  },
);
