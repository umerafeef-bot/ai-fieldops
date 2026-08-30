import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SLA_MINUTES,
  PRIORITY_META,
  PRIORITY_ORDER,
  comparePriority,
  outranks,
  priorityFromRank,
  priorityRank,
  type PriorityValue,
} from './priority';

/**
 * Priority ordering is the one piece of Day 1 logic the whole dispatch queue rests
 * on, so it is tested as an ordering rather than as five hard-coded numbers: a future
 * priority level inserted in the middle must not be able to pass these tests while
 * quietly breaking the sort.
 */
describe('priority ordering', () => {
  it('ranks in declaration order, most urgent first', () => {
    expect(priorityRank('CRITICAL')).toBe(0);
    expect(priorityRank('LOW')).toBe(PRIORITY_ORDER.length - 1);
  });

  it('is strictly monotonic across the whole scale', () => {
    const ranks = PRIORITY_ORDER.map(priorityRank);
    for (let i = 1; i < ranks.length; i += 1) {
      expect(ranks[i]).toBeGreaterThan(ranks[i - 1] as number);
    }
  });

  it('round-trips through rank', () => {
    for (const priority of PRIORITY_ORDER) {
      expect(priorityFromRank(priorityRank(priority))).toBe(priority);
    }
  });

  it('returns null for a rank outside the scale rather than undefined behaviour', () => {
    expect(priorityFromRank(-1)).toBeNull();
    expect(priorityFromRank(PRIORITY_ORDER.length)).toBeNull();
    expect(priorityFromRank(1.5)).toBeNull();
  });
});

describe('comparePriority', () => {
  it('sorts a shuffled list back into scale order, deterministically', () => {
    const shuffled: PriorityValue[] = ['NORMAL', 'CRITICAL', 'LOW', 'HIGH', 'URGENT'];
    expect([...shuffled].sort(comparePriority)).toEqual([...PRIORITY_ORDER]);
  });

  it('returns 0 only for equal priorities, so callers must add a tiebreaker', () => {
    for (const a of PRIORITY_ORDER) {
      for (const b of PRIORITY_ORDER) {
        expect(comparePriority(a, b) === 0).toBe(a === b);
      }
    }
  });

  it('is antisymmetric', () => {
    for (const a of PRIORITY_ORDER) {
      for (const b of PRIORITY_ORDER) {
        const ab = comparePriority(a, b);
        const ba = comparePriority(b, a);
        // When equal, both are 0; when unequal, one is positive and the other negative.
        expect(ab === 0 && ba === 0).toBe(a === b);
        if (ab !== 0) expect(Math.sign(ab)).toBe(-Math.sign(ba));
      }
    }
  });

  it('is transitive, which is what makes Array.sort stable and total here', () => {
    for (const a of PRIORITY_ORDER) {
      for (const b of PRIORITY_ORDER) {
        for (const c of PRIORITY_ORDER) {
          if (comparePriority(a, b) <= 0 && comparePriority(b, c) <= 0) {
            expect(comparePriority(a, c)).toBeLessThanOrEqual(0);
          }
        }
      }
    }
  });
});

describe('outranks', () => {
  it('agrees with the comparator and is never true of a priority against itself', () => {
    for (const a of PRIORITY_ORDER) {
      expect(outranks(a, a)).toBe(false);
      for (const b of PRIORITY_ORDER) {
        expect(outranks(a, b)).toBe(comparePriority(a, b) < 0);
      }
    }
  });

  it('lets every higher band preempt every lower one', () => {
    expect(outranks('CRITICAL', 'URGENT')).toBe(true);
    expect(outranks('URGENT', 'NORMAL')).toBe(true);
    expect(outranks('NORMAL', 'LOW')).toBe(true);
    expect(outranks('LOW', 'NORMAL')).toBe(false);
  });
});

describe('priority metadata', () => {
  it('describes every level, with copy aimed at whoever is choosing', () => {
    for (const priority of PRIORITY_ORDER) {
      const meta = PRIORITY_META[priority];
      expect(meta.label).toMatch(/^[A-Z][a-z]+$/);
      // A description short enough to sit under a select is useless; one that needs
      // scrolling will not be read. Both bounds are deliberate.
      expect(meta.description.length).toBeGreaterThan(25);
      expect(meta.description.length).toBeLessThan(160);
      expect(meta.description.endsWith('.')).toBe(true);
    }
  });

  it('gives the rail a bar weight that never increases as urgency falls', () => {
    const weights = PRIORITY_ORDER.map((p) => PRIORITY_META[p].barWeight);
    for (let i = 1; i < weights.length; i += 1) {
      expect(weights[i]).toBeLessThanOrEqual(weights[i - 1] as number);
    }
    // At least one segment always draws, or the rail would vanish entirely.
    expect(Math.min(...weights)).toBeGreaterThan(0);
  });

  it('sets SLA targets that tighten with urgency and always allow time to arrive', () => {
    for (const priority of PRIORITY_ORDER) {
      const sla = DEFAULT_SLA_MINUTES[priority];
      expect(sla.respondWithin).toBeLessThan(sla.resolveWithin);
      expect(Number.isInteger(sla.respondWithin)).toBe(true);
      expect(Number.isInteger(sla.resolveWithin)).toBe(true);
    }
    for (let i = 1; i < PRIORITY_ORDER.length; i += 1) {
      const tighter = DEFAULT_SLA_MINUTES[PRIORITY_ORDER[i - 1] as PriorityValue];
      const looser = DEFAULT_SLA_MINUTES[PRIORITY_ORDER[i] as PriorityValue];
      expect(tighter.respondWithin).toBeLessThanOrEqual(looser.respondWithin);
      expect(tighter.resolveWithin).toBeLessThanOrEqual(looser.resolveWithin);
    }
  });

  it('freezes the tables, so a caller cannot mutate shared domain data', () => {
    expect(Object.isFrozen(PRIORITY_META)).toBe(true);
    expect(Object.isFrozen(DEFAULT_SLA_MINUTES)).toBe(true);
  });
});
