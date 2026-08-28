import { NextResponse } from 'next/server';
import { defineRoute } from '@/lib/api/handler';
import { successResponse } from '@/lib/api/response';
import { withSecureHeaders, applyHsts } from '@/lib/security/headers';
import { requireViewerCan } from '@/lib/auth/context';
import { prisma } from '@/lib/db';
import { serverEnv } from '@/lib/env/server';

export const GET = defineRoute({}, async ({ requestId }) => {
  const viewer = await requireViewerCan('technician:read');
  const technicians = await prisma.technician.findMany({
    where: { organizationId: viewer.organizationId, archivedAt: null },
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      employeeCode: true,
      availability: true,
      maxConcurrentJobs: true,
      lastLatitude: true,
      lastLongitude: true,
      lastLocationAt: true,
      createdAt: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          avatarUrl: true,
        },
      },
      skills: {
        select: {
          proficiency: true,
          skill: { select: { id: true, key: true, name: true, description: true } },
        },
      },
      _count: { select: { jobs: true } },
    },
  });

  const response = successResponse({ technicians });
  response.headers.set('x-request-id', requestId);
  return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
});
