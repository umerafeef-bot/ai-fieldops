import { NextResponse } from 'next/server';
import { defineRoute } from '@/lib/api/handler';
import { successResponse } from '@/lib/api/response';
import { withSecureHeaders, applyHsts } from '@/lib/security/headers';
import { getViewer } from '@/lib/auth/context';
import { listSessionsForUser } from '@/lib/auth/context';
import { serverEnv } from '@/lib/env/server';

export const GET = defineRoute({}, async ({ requestId }) => {
  const viewer = await getViewer();
  if (!viewer) {
    const response = NextResponse.json({ error: { code: 'UNAUTHENTICATED', message: 'Sign in to continue.' } }, { status: 401 });
    response.headers.set('x-request-id', requestId);
    return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
  }

  const sessions = await listSessionsForUser(viewer.id);
  const response = successResponse({ sessions });
  response.headers.set('x-request-id', requestId);
  return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
});
