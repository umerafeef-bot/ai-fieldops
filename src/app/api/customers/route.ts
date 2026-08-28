import { z } from 'zod';
import { NextResponse } from 'next/server';
import { defineRoute } from '@/lib/api/handler';
import { successResponse } from '@/lib/api/response';
import { withSecureHeaders, applyHsts } from '@/lib/security/headers';
import { requestActorInfo } from '@/lib/security/request-info';
import { requireViewerCan } from '@/lib/auth/context';
import { prisma } from '@/lib/db';
import { serverEnv } from '@/lib/env/server';

const CustomerSchema = z.object({
  name: z.string().min(1).max(200),
  email: z.string().email().optional().nullable(),
  phone: z.string().optional().nullable(),
  companyName: z.string().optional().nullable(),
  addressLine1: z.string().optional().nullable(),
  addressLine2: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  region: z.string().optional().nullable(),
  postalCode: z.string().optional().nullable(),
  country: z.string().optional().nullable(),
  latitude: z.number().optional().nullable(),
  longitude: z.number().optional().nullable(),
  notes: z.string().optional().nullable(),
});

export const GET = defineRoute({}, async ({ requestId }) => {
  const viewer = await requireViewerCan('customer:read');
  const customers = await prisma.customer.findMany({
    where: { organizationId: viewer.organizationId, archivedAt: null },
    orderBy: { name: 'asc' },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      companyName: true,
      addressLine1: true,
      addressLine2: true,
      city: true,
      region: true,
      postalCode: true,
      country: true,
      latitude: true,
      longitude: true,
      notes: true,
      createdAt: true,
    },
  });

  const response = successResponse({ customers });
  response.headers.set('x-request-id', requestId);
  return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
});

export const POST = defineRoute(
  { body: CustomerSchema },
  async ({ body, requestId, request }) => {
    const viewer = await requireViewerCan('customer:create');
    const actor = requestActorInfo({ headers: request.headers });
    const data = body as z.infer<typeof CustomerSchema>;

    const customer = await prisma.customer.create({
      data: {
        organizationId: viewer.organizationId,
        name: data.name,
        email: data.email,
        phone: data.phone,
        companyName: data.companyName,
        addressLine1: data.addressLine1,
        addressLine2: data.addressLine2,
        city: data.city,
        region: data.region,
        postalCode: data.postalCode,
        country: data.country,
        latitude: data.latitude,
        longitude: data.longitude,
        notes: data.notes,
      },
    });

    await prisma.auditLog.create({
      data: {
        organizationId: viewer.organizationId,
        actorUserId: viewer.id,
        actorRole: viewer.role,
        actorLabel: viewer.name,
        action: 'customer.created',
        entityType: 'Customer',
        entityId: customer.id,
        summary: `Created customer ${customer.name}`,
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
    });

    const response = successResponse({ customer });
    response.headers.set('x-request-id', requestId);
    return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
  },
);
