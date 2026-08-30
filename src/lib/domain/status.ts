import type { JobStatus, QueueItemState, ServiceRequestStatus, TechnicianAvailability } from '@prisma/client';

/**
 * Display metadata for the lifecycle enums.
 *
 * Labels are written from the reader's side of the screen, which is why they are
 * not just the enum name in sentence case: a customer seeing `TRIAGED` learns
 * nothing, whereas "Reviewed" tells them a person (or the analysis step) has looked
 * at it. Enum names stay stable for the database; labels stay honest for people.
 *
 * `tone` maps onto Badge variants so status colour is consistent everywhere a
 * status appears, and `terminal` marks the states after which nothing more happens
 * — used to stop polling, hide actions and grey out rows.
 *
 * Types only from `@prisma/client`, so this module is safe in client components.
 */

export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

export type StatusMeta = {
  readonly label: string;
  /** One line explaining what the state means, for tooltips and detail headers. */
  readonly description: string;
  readonly tone: StatusTone;
  readonly terminal: boolean;
};

export const SERVICE_REQUEST_STATUS_META = {
  SUBMITTED: {
    label: 'Submitted',
    description: 'Received and waiting to be reviewed.',
    tone: 'neutral',
    terminal: false,
  },
  TRIAGED: {
    label: 'Reviewed',
    description: 'Category, priority and skills are set. Ready to be queued.',
    tone: 'info',
    terminal: false,
  },
  QUEUED: {
    label: 'In queue',
    description: 'Waiting for a technician, in priority then arrival order.',
    tone: 'info',
    terminal: false,
  },
  ASSIGNED: {
    label: 'Assigned',
    description: 'A technician has been given the work.',
    tone: 'info',
    terminal: false,
  },
  IN_PROGRESS: {
    label: 'In progress',
    description: 'A technician is working on it now.',
    tone: 'info',
    terminal: false,
  },
  ON_HOLD: {
    label: 'On hold',
    description: 'Paused — usually waiting on parts, access or the customer.',
    tone: 'warning',
    terminal: false,
  },
  COMPLETED: {
    label: 'Completed',
    description: 'Work finished and signed off.',
    tone: 'success',
    terminal: true,
  },
  CANCELLED: {
    label: 'Cancelled',
    description: 'Withdrawn before the work was done.',
    tone: 'neutral',
    terminal: true,
  },
} as const satisfies Record<ServiceRequestStatus, StatusMeta>;

export const JOB_STATUS_META = {
  PENDING: {
    label: 'Not accepted',
    description: 'Sent to a technician, waiting for them to accept.',
    tone: 'warning',
    terminal: false,
  },
  ACCEPTED: {
    label: 'Accepted',
    description: 'The technician has taken the job but has not set out.',
    tone: 'info',
    terminal: false,
  },
  TRAVELING: {
    label: 'On the way',
    description: 'The technician is travelling to site.',
    tone: 'info',
    terminal: false,
  },
  IN_PROGRESS: {
    label: 'On site',
    description: 'Work is in progress on site.',
    tone: 'info',
    terminal: false,
  },
  PAUSED: {
    label: 'Paused',
    description: 'Stopped for now, with a reason recorded.',
    tone: 'warning',
    terminal: false,
  },
  COMPLETED: {
    label: 'Completed',
    description: 'Work finished, notes and parts recorded.',
    tone: 'success',
    terminal: true,
  },
  CANCELLED: {
    label: 'Cancelled',
    description: 'Called off before completion.',
    tone: 'neutral',
    terminal: true,
  },
  FAILED: {
    label: 'Could not complete',
    description: 'Attended but the work could not be finished. Needs a revisit.',
    tone: 'danger',
    terminal: true,
  },
} as const satisfies Record<JobStatus, StatusMeta>;

export const QUEUE_ITEM_STATE_META = {
  WAITING: {
    label: 'Waiting',
    description: 'Holding its position in the queue.',
    tone: 'info',
    terminal: false,
  },
  RESERVED: {
    label: 'Being assigned',
    description: 'Held briefly while an assignment is completed, so two dispatchers cannot claim it at once.',
    tone: 'warning',
    terminal: false,
  },
  ASSIGNED: {
    label: 'Assigned',
    description: 'Left the queue for a job.',
    tone: 'success',
    terminal: true,
  },
  DISMISSED: {
    label: 'Removed',
    description: 'Taken out of the queue without being assigned.',
    tone: 'neutral',
    terminal: true,
  },
} as const satisfies Record<QueueItemState, StatusMeta>;

export const TECHNICIAN_AVAILABILITY_META = {
  AVAILABLE: {
    label: 'Available',
    description: 'On shift and able to take work.',
    tone: 'success',
    terminal: false,
  },
  BUSY: {
    label: 'On a job',
    description: 'On shift but already assigned.',
    tone: 'info',
    terminal: false,
  },
  OFF_SHIFT: {
    label: 'Off shift',
    description: 'Outside working hours.',
    tone: 'neutral',
    terminal: false,
  },
  ON_LEAVE: {
    label: 'On leave',
    description: 'Away and not to be assigned work.',
    tone: 'neutral',
    terminal: false,
  },
} as const satisfies Record<TechnicianAvailability, StatusMeta>;

/**
 * States a customer-facing view treats as "open".
 *
 * Derived from `terminal` rather than listed by hand, so a new state cannot be
 * quietly left out of the filter that decides what a customer sees as outstanding.
 */
export const OPEN_REQUEST_STATUSES: readonly ServiceRequestStatus[] = Object.freeze(
  (Object.keys(SERVICE_REQUEST_STATUS_META) as ServiceRequestStatus[]).filter(
    (status) => !SERVICE_REQUEST_STATUS_META[status].terminal,
  ),
);

export const ACTIVE_JOB_STATUSES: readonly JobStatus[] = Object.freeze(
  (Object.keys(JOB_STATUS_META) as JobStatus[]).filter((status) => !JOB_STATUS_META[status].terminal),
);
