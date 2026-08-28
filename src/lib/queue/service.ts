import { prisma } from '@/lib/db';
import { logger } from '@/lib/logger';
import { serverEnv } from '@/lib/env/server';
import type { Priority, QueueItemState, ServiceRequestStatus } from '@prisma/client';

// ============================ types =========================================

export interface EnqueueInput {
  readonly organizationId: string;
  readonly serviceRequestId: string;
  readonly priority: Priority;
}

export interface AssignInput {
  readonly organizationId: string;
  readonly technicianId: string;
  readonly assignedById: string;
}

export interface DismissInput {
  readonly queueItemId: string;
  readonly reason: string;
  readonly dismissedById: string;
}

// ============================ enqueue =======================================

/**
 * Enqueues a service request into the dispatch queue.
 *
 * Called after triage confirms category, priority and required skills.
 * The sequence is drawn from Organization.queueSequence inside the same
 * transaction, so concurrent submissions cannot collide.
 */
export async function enqueueServiceRequest(input: EnqueueInput): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const [org, existing] = await Promise.all([
      tx.organization.findUnique({ where: { id: input.organizationId }, select: { queueSequence: true } }),
      tx.queueItem.findUnique({ where: { serviceRequestId: input.serviceRequestId } }),
    ]);

    if (!org) throw new Error('Organization not found');
    if (existing) throw new Error('Service request is already in the queue');

    const sequence = org.queueSequence + 1;
    const priorityRank = priorityToRank(input.priority);

    await tx.queueItem.create({
      data: {
        organizationId: input.organizationId,
        serviceRequestId: input.serviceRequestId,
        state: 'WAITING',
        priorityRank,
        sequence,
      },
    });

    await tx.organization.update({
      where: { id: input.organizationId },
      data: { queueSequence: sequence },
    });

    await tx.serviceRequest.update({
      where: { id: input.serviceRequestId },
      data: { status: 'QUEUED' },
    });
  });
}

// ============================ dequeue / assign ===============================

/**
 * Returns the next waiting queue item for an organisation, in deterministic
 * order (priorityRank, sequence). Returns null if the queue is empty.
 */
export async function peekNextWaiting(organizationId: string): Promise<{ id: string; serviceRequestId: string; priorityRank: number; sequence: number } | null> {
  const item = await prisma.queueItem.findFirst({
    where: { organizationId, state: 'WAITING' },
    orderBy: [{ priorityRank: 'asc' }, { sequence: 'asc' }],
    select: { id: true, serviceRequestId: true, priorityRank: true, sequence: true },
  });

  return item ?? null;
}

/**
 * Assigns the next waiting item to a technician and creates a Job.
 *
 * The queue item is reserved first (state = RESERVED) so two concurrent
 * dispatchers cannot claim the same request. The reservation is held for a
 * short window; if the job is not created in time, the ageing pass returns
 * it to WAITING.
 */
export async function assignNextWaiting(input: AssignInput): Promise<{ jobId: string; queueItemId: string } | null> {
  const next = await peekNextWaiting(input.organizationId);
  if (!next) return null;

  await prisma.$transaction(async (tx) => {
    const updated = await tx.queueItem.updateMany({
      where: { id: next.id, state: 'WAITING' },
      data: {
        state: 'RESERVED',
        reservedAt: new Date(),
        reservedById: input.assignedById,
        reservationExpiresAt: new Date(Date.now() + 2 * 60 * 1000),
      },
    });

    if (updated.count === 0) {
      throw new Error('Queue item was claimed by another dispatcher');
    }

    const [org, technician] = await Promise.all([
      tx.organization.findUnique({ where: { id: input.organizationId }, select: { jobSequence: true } }),
      tx.technician.findUnique({ where: { id: input.technicianId }, select: { id: true } }),
    ]);

    if (!org) throw new Error('Organization not found');
    if (!technician) throw new Error('Technician not found');

    const sequence = org.jobSequence + 1;
    const reference = `JOB-${String(sequence).padStart(6, '0')}`;

    const job = await tx.job.create({
      data: {
        organizationId: input.organizationId,
        serviceRequestId: next.serviceRequestId,
        technicianId: input.technicianId,
        reference,
        status: 'PENDING',
        assignedAt: new Date(),
      },
    });

    await tx.organization.update({
      where: { id: input.organizationId },
      data: { jobSequence: sequence },
    });

    await tx.queueItem.update({
      where: { id: next.id },
      data: { state: 'ASSIGNED', assignedAt: new Date() },
    });

    await tx.serviceRequest.update({
      where: { id: next.serviceRequestId },
      data: { status: 'ASSIGNED', respondedAt: new Date() },
    });
  });

  return { jobId: next.serviceRequestId, queueItemId: next.id };
}

// ============================ dismiss ======================================

export async function dismissQueueItem(input: DismissInput): Promise<void> {
  await prisma.queueItem.update({
    where: { id: input.queueItemId },
    data: {
      state: 'DISMISSED',
      dismissedAt: new Date(),
      dismissReason: input.reason,
    },
  });
}

// ============================ ageing / escalation ===========================

/**
 * Ages the queue: returns expired reservations to WAITING, and increments
 * escalation count for items that have waited past their SLA target.
 */
export async function ageQueue(organizationId: string): Promise<{ returned: number; escalated: number }> {
  const result = { returned: 0, escalated: 0 };

  await prisma.$transaction(async (tx) => {
    const expired = await tx.queueItem.findMany({
      where: {
        organizationId,
        state: 'RESERVED',
        reservationExpiresAt: { lt: new Date() },
      },
      select: { id: true },
    });

    if (expired.length > 0) {
      const ids = expired.map((item) => item.id);
      await tx.queueItem.updateMany({
        where: { id: { in: ids } },
        data: { state: 'WAITING', reservedAt: null, reservedById: null, reservationExpiresAt: null },
      });
      result.returned = ids.length;
    }

    const slaPolicy = await tx.slaPolicy.findFirst({
      where: { organizationId },
      orderBy: { priority: 'asc' },
      select: { priority: true, respondWithinMinutes: true },
    });

    if (!slaPolicy) return;

    const threshold = new Date(Date.now() - slaPolicy.respondWithinMinutes * 60 * 1000);

    const overdue = await tx.queueItem.findMany({
      where: {
        organizationId,
        state: 'WAITING',
        enqueuedAt: { lt: threshold },
        escalationCount: { lt: 5 },
      },
      orderBy: [{ priorityRank: 'asc' }, { sequence: 'asc' }],
    });

    if (overdue.length > 0) {
      const ids = overdue.map((item) => item.id);
      await tx.queueItem.updateMany({
        where: { id: { in: ids } },
        data: { escalationCount: { increment: 1 }, lastEscalatedAt: new Date() },
      });
      result.escalated = ids.length;
    }
  });

  return result;
}

// ============================ helpers =======================================

function priorityToRank(priority: Priority): number {
  const map: Record<Priority, number> = {
    CRITICAL: 0,
    URGENT: 1,
    HIGH: 2,
    NORMAL: 3,
    LOW: 4,
  };
  return map[priority];
}

// ============================ queue state ==================================

export interface QueueSnapshot {
  readonly waiting: number;
  readonly reserved: number;
  readonly assigned: number;
  readonly dismissed: number;
  readonly nextItem: { id: string; serviceRequestId: string; priorityRank: number; sequence: number } | null;
}

export async function getQueueSnapshot(organizationId: string): Promise<QueueSnapshot> {
  const [waiting, reserved, assigned, dismissed, nextItem] = await Promise.all([
    prisma.queueItem.count({ where: { organizationId, state: 'WAITING' } }),
    prisma.queueItem.count({ where: { organizationId, state: 'RESERVED' } }),
    prisma.queueItem.count({ where: { organizationId, state: 'ASSIGNED' } }),
    prisma.queueItem.count({ where: { organizationId, state: 'DISMISSED' } }),
    peekNextWaiting(organizationId),
  ]);

  return {
    waiting,
    reserved,
    assigned,
    dismissed,
    nextItem,
  };
}
