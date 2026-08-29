import { z } from 'zod';
import { NextResponse } from 'next/server';
import { defineRoute } from '@/lib/api/handler';
import { successResponse } from '@/lib/api/response';
import { withSecureHeaders, applyHsts } from '@/lib/security/headers';
import { requestActorInfo } from '@/lib/security/request-info';
import { requireViewerCan } from '@/lib/auth/context';
import { prisma } from '@/lib/db';
import { serverEnv } from '@/lib/env/server';

const ServiceRequestSchema = z.object({
  customerId: z.string().min(1),
  title: z.string().min(1).max(200),
  description: z.string().min(1).max(4000),
  priority: z.enum(['CRITICAL', 'URGENT', 'HIGH', 'NORMAL', 'LOW']).default('NORMAL'),
  category: z.string().optional(),
  addressLine1: z.string().optional(),
  addressLine2: z.string().optional(),
  city: z.string().optional(),
  region: z.string().optional(),
  postalCode: z.string().optional(),
  country: z.string().optional(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  estimatedDurationMinutes: z.number().int().positive().optional(),
  suggestedParts: z.any().optional(),
});

export const GET = defineRoute({}, async ({ requestId, request }) => {
  const viewer = await requireViewerCan('request:read');
  const where: Record<string, unknown> = { organizationId: viewer.organizationId };

  const status = new URLSearchParams(new URL(request.url).search).get('status');
  if (status) where.status = status;

  const requests = await prisma.serviceRequest.findMany({
    where,
    orderBy: { submittedAt: 'desc' },
    select: {
      id: true,
      reference: true,
      title: true,
      description: true,
      category: true,
      priority: true,
      status: true,
      triageConfirmed: true,
      estimatedDurationMinutes: true,
      suggestedParts: true,
      addressLine1: true,
      addressLine2: true,
      city: true,
      region: true,
      postalCode: true,
      country: true,
      latitude: true,
      longitude: true,
      submittedAt: true,
      triagedAt: true,
      respondedAt: true,
      completedAt: true,
      createdAt: true,
      customer: { select: { id: true, name: true, companyName: true } },
      createdBy: { select: { id: true, name: true, email: true } },
    },
  });

  const response = successResponse({ requests });
  response.headers.set('x-request-id', requestId);
  return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
});

export const POST = defineRoute(
  { body: ServiceRequestSchema },
  async ({ body, requestId, request }) => {
    const viewer = await requireViewerCan('request:create');
    const actor = requestActorInfo({ headers: request.headers });

    const data = body as z.infer<typeof ServiceRequestSchema>;

    const [org] = await Promise.all([
      prisma.organization.findUnique({ where: { id: viewer.organizationId }, select: { requestSequence: true } }),
    ]);

    if (!org) {
      const response = NextResponse.json({ error: { code: 'NOT_FOUND', message: 'Organization not found.' } }, { status: 404 });
      response.headers.set('x-request-id', requestId);
      return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
    }

    const reference = `SR-${String(org.requestSequence + 1).padStart(6, '0')}`;

    const requestRecord = await prisma.serviceRequest.create({
      data: {
        organizationId: viewer.organizationId,
        reference,
        customerId: data.customerId,
        title: data.title,
        description: data.description,
        category: data.category,
        priority: data.priority,
        addressLine1: data.addressLine1,
        addressLine2: data.addressLine2,
        city: data.city,
        region: data.region,
        postalCode: data.postalCode,
        country: data.country,
        latitude: data.latitude,
        longitude: data.longitude,
        estimatedDurationMinutes: data.estimatedDurationMinutes,
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
        suggestedParts: data.suggestedParts ? JSON.parse(JSON.stringify(data.suggestedParts)) : undefined,
        createdById: viewer.id,
      },
    });

    await prisma.organization.update({
      where: { id: viewer.organizationId },
      data: { requestSequence: { increment: 1 } },
    });

    await prisma.auditLog.create({
      data: {
        organizationId: viewer.organizationId,
        actorUserId: viewer.id,
        actorRole: viewer.role,
        actorLabel: viewer.name,
        action: 'request.created',
        entityType: 'ServiceRequest',
        entityId: requestRecord.id,
        summary: `Created ${requestRecord.reference}`,
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
    });

    const response = successResponse({ request: requestRecord });
    response.headers.set('x-request-id', requestId);
    return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
  },
);
