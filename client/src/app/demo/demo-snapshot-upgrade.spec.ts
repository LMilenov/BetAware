import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { seedDemoGoals } from './demo-goal-seed';
import { DEMO_STORAGE_KEY, DemoStorage } from './demo-storage';
import { byteLength, MAX_DEMO_BYTES, validLegacySnapshot, validSnapshot } from './demo-model';
import { generateDemoTransactions } from './demo-seed';

const anchor = '2028-01-31';
const old = { schemaVersion: 1, datasetVersion: 1, anchor, nextId: 1000, version: 7,
  sessionId: 'a'.repeat(32), transactions: generateDemoTransactions(anchor).map((transaction, index) =>
    index === 0 ? { ...transaction, note: 'Edited locally' } : transaction),
};

describe('Demo storage schema upgrade', () => {
  function fixture(value: object) {
    const raw = JSON.stringify(value);
    const values = new Map([[DEMO_STORAGE_KEY, raw]]);
    let blocked = true;
    const sessionStorage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { if (blocked) throw Error('Quota'); values.set(key, value); },
      removeItem: (key: string) => values.delete(key),
    };
    TestBed.configureTestingModule({ providers: [{ provide: DOCUMENT, useValue: { defaultView: { sessionStorage } } }] });
    return { storage: TestBed.inject(DemoStorage), raw, values, unblock: () => { blocked = false; } };
  }

  it('keeps the previous snapshot on failure and upgrades once on retry', () => {
    // Use a past anchor to respect the existing transaction snapshot validation.
    const fixtureDate = '2024-01-31';
    const legacy = { ...old, anchor: fixtureDate, transactions: generateDemoTransactions(fixtureDate).map((row, i) =>
      i === 0 ? { ...row, note: 'Edited locally' } : row) };
    const { storage, raw, values, unblock } = fixture(legacy);
    expect(validLegacySnapshot(legacy)).toBe(true);
    expect(storage.restore(seedDemoGoals)).toEqual({ kind: 'upgrade-blocked' });
    expect(values.get(DEMO_STORAGE_KEY)).toBe(raw);
    unblock();
    const result = storage.restore(seedDemoGoals);
    expect(result.kind).toBe('restored');
    if (result.kind !== 'restored') throw Error('Unable to upgrade');
    expect(result.snapshot).toMatchObject({ ...legacy, schemaVersion: 2, version: 8 });
    expect(result.snapshot.goals).toHaveLength(3);
    expect(result.snapshot.goalContributions).toHaveLength(6);
    expect(validSnapshot(result.snapshot)).toBe(true);
    expect(storage.restore()).toEqual(result);
  });

  it('measures bytes rather than character count and rejects oversized and malformed snapshots', () => {
    const multiByte = '界'.repeat(Math.floor(MAX_DEMO_BYTES / 3) + 1);
    expect(multiByte.length).toBeLessThan(MAX_DEMO_BYTES);
    expect(byteLength(multiByte)).toBeGreaterThan(MAX_DEMO_BYTES);
    const { storage } = fixture({ ...old, extra: multiByte });
    expect(storage.restore(seedDemoGoals).kind).toBe('invalid');
  });
});
