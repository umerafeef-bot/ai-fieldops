import { z } from 'zod';
import { defineRoute } from '@/lib/api/handler';
import { successResponse } from '@/lib/api/response';
import { withSecureHeaders, applyHsts } from '@/lib/security/headers';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { requestActorInfo } from '@/lib/security/request-info';
import { issueVerificationToken } from '@/lib/auth/verification-tokens';
import { sendPasswordResetEmail } from '@/lib/email/auth-email';
import { findSignInCandidate } from '@/lib/auth/credentials';
import { writeAuditLog } from '@/lib/security/audit';
import { serverEnv } from '@/lib/env/server';

export const POST = defineRoute(
  { body: z.object({ email: z.string().email(), organizationSlug: z.string().optional() }) },
  async ({ body, requestId, request }) => {
    const actor = requestActorInfo({ headers: request.headers });
    await checkRateLimit('auth:password-reset', body.email.toLowerCase());

    const lookup = await findSignInCandidate(body.email, body.organizationSlug);
    let userId: string | null = null;

    if (lookup.status === 'found') {
      const candidate = lookup.candidate;
      if (candidate.status === 'ACTIVE') {
        const token = await issueVerificationToken(candidate.id, 'PASSWORD_RESET');
        await sendPasswordResetEmail({
          to: candidate.email,
          name: candidate.name,
          token: token.token,
        });
        userId = candidate.id;
      }
    }

    await writeAuditLog({
      action: 'auth.password.reset_requested',
      actor: userId ? { userId, label: body.email } : null,
      entityType: 'User',
      entityId: userId ?? undefined,
      summary: 'Password reset requested',
      requestId,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    });

    const response = successResponse({ sent: true });
    response.headers.set('x-request-id', requestId);
    return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
  },
);
