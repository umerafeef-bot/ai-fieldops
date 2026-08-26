import { describe, expect, it } from 'vitest';
import {
  ACTIVE_JOB_STATUSES,
  JOB_STATUS_META,
  OPEN_REQUEST_STATUSES,
  QUEUE_ITEM_STATE_META,
  SERVICE_REQUEST_STATUS_META,
  TECHNICIAN_AVAILABILITY_META,
  type StatusMeta,
  type StatusTone,
} from './status';

/**
 * These tables decide what four different audiences believe is happening to a piece
 * of work, so the tests check the properties every table must hold rather than
 * re-listing the labels. A new enum member is caught by the compiler
 * (`satisfies Record<Enum, StatusMeta>`); everything the compiler cannot see about
 * *quality* is caught here.
 */
const TONES: readonly StatusTone[] = ['neutral', 'info', 'success', 'warning', 'danger'];

const TABLES = {
  'service request': SERVICE_REQUEST_STATUS_META,
  job: JOB_STATUS_META,
  'queue item': QUEUE_ITEM_STATE_META,
  'technician availability': TECHNICIAN_AVAILABILITY_META,
} as const satisfies Record<string, Record<string, StatusMeta>>;

const entries = (table: Record<string, StatusMeta>) => Object.entries(table);

describe.each(Object.entries(TABLES))('%s status metadata', (_name, table) => {
  it('is never empty', () => {
    expect(entries(table).length).toBeGreaterThan(1);
  });

  it('gives every state a label written for a reader, not the enum name', () => {
    for (const [key, meta] of entries(table)) {
      expect(meta.label.length).toBeGreaterThan(1);
      // `TRIAGED` tells a customer nothing; "Reviewed" does.
      expect(meta.label).not.toBe(key);
      expect(meta.label).not.toBe(key.toLowerCase());
      expect(meta.label.trim()).toBe(meta.label);
      expect(meta.label).not.toContain('_');
    }
  });

  it('never shows two states with the same label', () => {
    // Two rows that read identically are indistinguishable to the person reading them.
    const labels = entries(table).map(([, meta]) => meta.label);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it('explains each state in one complete sentence', () => {
    for (const [, meta] of entries(table)) {
      expect(meta.description.length).toBeGreaterThanOrEqual(20);
      expect(meta.description.length).toBeLessThanOrEqual(140);
      expect(meta.description.endsWith('.')).toBe(true);
      expect(meta.description).not.toBe(meta.label);
    }
  });

  it('uses a tone the Badge component can actually render', () => {
    for (const [, meta] of entries(table)) {
      expect(TONES).toContain(meta.tone);
    }
  });

  it('never dresses a finished state as one still in flight', () => {
    // `info` means "moving" and `warning` means "needs you"; neither is true once
    // nothing more will happen. Getting this wrong makes closed work look open.
    for (const [key, meta] of entries(table)) {
      if (meta.terminal) {
        expect(['success', 'neutral', 'danger'], `${key} is terminal`).toContain(meta.tone);
      }
    }
  });
});

describe('lifecycle shape', () => {
  it('lets work finish', () => {
    for (const name of ['service request', 'job', 'queue item'] as const) {
      const terminal = entries(TABLES[name]).filter(([, meta]) => meta.terminal);
      expect(terminal.length, `${name} has no terminal state`).toBeGreaterThan(0);
    }
  });

  it('never treats a person as finished', () => {
    // Availability describes someone's day, not a lifecycle: it always changes again.
    for (const [, meta] of entries(TECHNICIAN_AVAILABILITY_META)) {
      expect(meta.terminal).toBe(false);
    }
  });

  it('distinguishes a request being handled from a technician standing in the room', () => {
    // Same enum name, two audiences: the customer reads the request, the dispatcher
    // reads the job. Collapsing these to one word loses the information.
    expect(SERVICE_REQUEST_STATUS_META.IN_PROGRESS.label).not.toBe(JOB_STATUS_META.IN_PROGRESS.label);
  });

  it('records failure separately from cancellation', () => {
    // "Attended and could not finish" needs a revisit; "cancelled" does not. One tone
    // must be alarming and the other must not.
    expect(JOB_STATUS_META.FAILED.tone).toBe('danger');
    expect(JOB_STATUS_META.CANCELLED.tone).not.toBe('danger');
  });
});

describe('derived filters', () => {
  it('counts exactly the states nothing has finished in', () => {
    expect([...OPEN_REQUEST_STATUSES].sort()).toEqual(
      entries(SERVICE_REQUEST_STATUS_META)
        .filter(([, meta]) => !meta.terminal)
        .map(([key]) => key)
        .sort(),
    );
    expect([...ACTIVE_JOB_STATUSES].sort()).toEqual(
      entries(JOB_STATUS_META)
        .filter(([, meta]) => !meta.terminal)
        .map(([key]) => key)
        .sort(),
    );
  });

  it('excludes the finished states from the open lists', () => {
    expect(OPEN_REQUEST_STATUSES).not.toContain('COMPLETED');
    expect(OPEN_REQUEST_STATUSES).not.toContain('CANCELLED');
    expect(ACTIVE_JOB_STATUSES).not.toContain('COMPLETED');
    expect(ACTIVE_JOB_STATUSES).not.toContain('FAILED');
    expect(ACTIVE_JOB_STATUSES).toContain('PENDING');
  });

  it('cannot be mutated by a caller that filters in place', () => {
    // These are module-level singletons; a `.push` or `.sort` in one dashboard would
    // otherwise change what every other screen counts as open.
    expect(Object.isFrozen(OPEN_REQUEST_STATUSES)).toBe(true);
    expect(Object.isFrozen(ACTIVE_JOB_STATUSES)).toBe(true);
  });
});
