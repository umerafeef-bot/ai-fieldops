import { setSessionCookie } from '@/lib/auth/cookies';
import { NextResponse } from 'next/server';
import { defineRoute } from '@/lib/api/handler';
import { successResponse } from '@/lib/api/response';
import { withSecureHeaders, applyHsts } from '@/lib/security/headers';
import { requestActorInfo } from '@/lib/security/request-info';
import { signInSchema, type SignInInput } from '@/lib/auth/schemas';
import {
  findSignInCandidate,
  equalizeMissingAccount,
  verifyCandidatePassword,
} from '@/lib/auth/credentials';
import {
  createSession,
} from '@/lib/auth/context';
import { recordFailedAttempt, recordSuccessfulLogin } from '@/lib/auth/lockout';
import { twoFactorStatus } from '@/lib/auth/two-factor';
import { writeAuditLog } from '@/lib/security/audit';
import { serverEnv } from '@/lib/env/server';
import { toViewer } from '@/lib/auth/viewer';

export const POST = defineRoute(
  { body: signInSchema },
  async ({ body, requestId, request }) => {
    const input = body as SignInInput;
    const actor = requestActorInfo({ headers: request.headers });
    const normalizedEmail = input.email.toLowerCase();

    const lookup = await findSignInCandidate(normalizedEmail, input.organizationSlug);

    if (lookup.status === 'ambiguous') {
      await writeAuditLog({
        action: 'auth.sign_in.blocked',
        actor: null,
        entityType: 'User',
        summary: `Ambiguous sign-in for ${normalizedEmail}`,
        requestId,
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      });
      const response = NextResponse.json({ error: { code: 'VALIDATION_FAILED', message: 'Please specify your organisation.' } }, { status: 400 });
      response.headers.set('x-request-id', requestId);
      return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
    }

    if (lookup.status === 'not-found') {
      await equalizeMissingAccount();
      await writeAuditLog({
        action: 'auth.sign_in.failed',
        actor: null,
        entityType: 'User',
        summary: `No account for ${normalizedEmail}`,
        requestId,
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      });
      const response = NextResponse.json({ error: { code: 'VALIDATION_FAILED', message: 'Invalid credentials.' } }, { status: 400 });
      response.headers.set('x-request-id', requestId);
      return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
    }

    const candidate = lookup.candidate;

    if (candidate.status === 'SUSPENDED' || candidate.status === 'DEACTIVATED') {
      await writeAuditLog({
        action: 'auth.sign_in.blocked',
        actor: { userId: candidate.id, label: candidate.email },
        entityType: 'User',
        entityId: candidate.id,
        organizationId: candidate.organizationId,
        summary: `Account ${candidate.status.toLowerCase()}`,
        requestId,
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      });
      const response = NextResponse.json({ error: { code: 'VALIDATION_FAILED', message: 'Account is not active.' } }, { status: 400 });
      response.headers.set('x-request-id', requestId);
      return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
    }

    const lockout = { failedLoginAttempts: candidate.failedLoginAttempts, lockedUntil: candidate.lockedUntil };
    if (lockout.lockedUntil && lockout.lockedUntil.getTime() > Date.now()) {
      await writeAuditLog({
        action: 'auth.sign_in.blocked',
        actor: { userId: candidate.id, label: candidate.email },
        entityType: 'User',
        entityId: candidate.id,
        organizationId: candidate.organizationId,
        summary: 'Account locked',
        requestId,
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      });
      const response = NextResponse.json({ error: { code: 'RATE_LIMITED', message: 'Account is locked. Try again later.', retryAfterSeconds: Math.ceil((lockout.lockedUntil.getTime() - Date.now()) / 1000) } }, { status: 429 });
      response.headers.set('x-request-id', requestId);
      return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
    }

    const passwordOk = await verifyCandidatePassword(candidate, input.password);
    if (!passwordOk) {
      const attempt = await recordFailedAttempt(candidate.id);
      await writeAuditLog({
        action: 'auth.sign_in.failed',
        actor: { userId: candidate.id, label: candidate.email },
        entityType: 'User',
        entityId: candidate.id,
        organizationId: candidate.organizationId,
        summary: `Wrong password (attempt ${attempt.attempts})`,
        requestId,
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      });
      if (attempt.locked) {
        await writeAuditLog({
          action: 'auth.account.locked',
          actor: { userId: candidate.id, label: candidate.email },
          entityType: 'User',
          entityId: candidate.id,
          organizationId: candidate.organizationId,
          summary: `Locked until ${attempt.lockedUntil?.toISOString()}`,
          requestId,
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        });
      }
      const response = NextResponse.json({ error: { code: 'VALIDATION_FAILED', message: 'Invalid credentials.' } }, { status: 400 });
      response.headers.set('x-request-id', requestId);
      return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
    }

    const twoFactor = await twoFactorStatus(candidate.id);
    const session = await createSession({
      userId: candidate.id,
      twoFactorSatisfied: !twoFactor.enabled,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    });

    if (twoFactor.enabled) {
      setSessionCookie(session.token, session.maxAgeSeconds);
      const response = NextResponse.json({ requiresTwoFactor: true, sessionId: session.sessionId } as const, { status: 401 });
      response.headers.set('x-request-id', requestId);
      return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
    }

    await recordSuccessfulLogin(candidate.id);

    await writeAuditLog({
      action: 'auth.sign_in.succeeded',
      actor: { userId: candidate.id, role: candidate.role, label: candidate.email },
      entityType: 'User',
      entityId: candidate.id,
      organizationId: candidate.organizationId,
      summary: 'Signed in',
      requestId,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    });

    setSessionCookie(session.token, session.maxAgeSeconds);

    const viewer = toViewer({
      id: candidate.id,
      name: candidate.name,
      email: candidate.email,
      role: candidate.role,
      organizationId: candidate.organizationId,
      organization: { name: candidate.organization.name },
    });

    const response = successResponse({ session: { ...session, viewer }, token: session.token });
    response.headers.set('x-request-id', requestId);
    return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
  },
);
