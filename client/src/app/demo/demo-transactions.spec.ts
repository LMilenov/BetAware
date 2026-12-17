import { seedDemoGoals } from './demo-goal-seed';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Auth } from '../services/auth';
import { MAX_DEMO_BYTES, byteLength } from './demo-model';
import { DemoSession } from './demo-session';
import { DEMO_STORAGE_KEY } from './demo-storage';
import { DemoTransactions } from './demo-transactions';

const input = {
  amount: '12.34', type: 'Loss', category: 'Other', transactionDate: '2026-12-11',
  timeZone: 'UTC', note: '  Fictional example.  ',
};

describe('Demo transaction provider', () => {
  let session: DemoSession;
  let provider: DemoTransactions;

  beforeEach(() => {
    sessionStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T12:00:00Z'));
    const real = signal(null);
    TestBed.configureTestingModule({
      providers: [{ provide: Auth, useValue: { currentSession: real, getRequestSession: real } }],
    });
    session = preparedSession();
    provider = TestBed.inject(DemoTransactions);
    session.start();
  });

  afterEach(() => {
    vi.useRealTimers();
    sessionStorage.clear();
  });

  it('creates, reads, updates and deletes with stable IDs, UTC dates and exact cents', () => {
    const row = provider.create(session.resume()!, input);
    expect(row).toEqual(expect.objectContaining({
      id: 1000, amount: 12.34, currency: 'EUR', note: 'Fictional example.',
      transactionDay: '2026-12-11', transactionDate: '2026-12-11T12:00:00.000Z',
    }));
    expect(provider.read(session.resume()!, row.id)).toEqual(row);
    expect(session.resume()?.transactions.find(item => item.id === row.id)?.amountCents).toBe(1234);
    vi.setSystemTime(new Date('2026-12-11T13:00:00Z'));
    const updated = provider.update(session.resume()!, row.id, {
      ...input, type: 'WIN', category: 'poker', amount: '1e-2', note: ' ',
    });
    expect(updated).toEqual(expect.objectContaining({
      id: 1000, type: 'Win', category: 'Poker', amount: 0.01, note: null,
      createdAt: row.createdAt, updatedAt: '2026-12-11T13:00:00.000Z',
    }));
    provider.delete(session.resume()!, row.id);
    expect(provider.read(session.resume()!, row.id)).toBeNull();
    expect(provider.create(session.resume()!, input).id).toBe(1001);
  });

  it('accepts minimum, maximum, 500-character notes and both legacy noon date forms', () => {
    const min = provider.create(session.resume()!, {
      ...input, amount: 0.01, transactionDate: '2026-12-11T12:00:00Z', currency: ' eur ',
    });
    const max = provider.create(session.resume()!, {
      ...input, amount: '100000.000', transactionDate: '2026-12-11T12:00:00.000Z', note: 'x'.repeat(500),
    });
    expect([min.amount, max.amount, max.note?.length]).toEqual([0.01, 100000, 500]);
  });

  it.each([
    [{ amount: '0' }, 'amount'], [{ amount: '0.001' }, 'amount'],
    [{ amount: '100000.01' }, 'amount'], [{ amount: '-1.00' }, 'amount'],
    [{ amount: '1e2147483648' }, 'amount'], [{ amount: Number.NaN }, 'amount'],
    [{ type: '3' }, 'type'], [{ category: 'Other ' }, 'category'],
    [{ currency: 'USD' }, 'currency'], [{ transactionDate: '2026-02-29' }, 'transactionDate'],
    [{ transactionDate: '2026-12-12' }, 'transactionDate'],
    [{ transactionDate: '2026-12-11T00:00:00Z' }, 'transactionDate'],
    [{ timeZone: '+05:00' }, 'timeZone'], [{ timeZone: 'Not/AZone' }, 'timeZone'],
    [{ note: 'x'.repeat(501) }, 'note'],
  ])('rejects invalid write %j atomically', (patch, field) => {
    const snapshot = session.resume()!;
    const persisted = sessionStorage.getItem(DEMO_STORAGE_KEY);
    expect(() => provider.create(snapshot, { ...input, ...patch })).toThrow(expect.objectContaining({ field }));
    expect(() => provider.update(snapshot, 1, { ...input, ...patch })).toThrow(expect.objectContaining({ field }));
    expect(session.resume()).toBe(snapshot);
    expect(sessionStorage.getItem(DEMO_STORAGE_KEY)).toBe(persisted);
  });

  it('uses the named zone for today and preserves the written calendar day', () => {
    vi.setSystemTime(new Date('2028-02-28T15:15:00Z'));
    const request = { ...input, transactionDate: '2028-02-29', timeZone: 'Asia/Tokyo' };
    const accepted = provider.create(session.resume()!, request);
    expect(accepted.transactionDay).toBe('2028-02-29');
    expect(() => provider.create(session.resume()!, { ...request, timeZone: 'America/New_York' })).toThrow('future');
  });

  it('filters inclusively, orders same-day records by ID and pages in both directions', () => {
    provider.create(session.resume()!, input);
    provider.create(session.resume()!, input);
    const snapshot = session.resume()!;
    const first = provider.getPage(snapshot, 20, 'All');
    const second = provider.getPage(snapshot, 20, 'All', first.nextCursor!);
    expect(first.items.slice(0, 2).map(row => row.id)).toEqual([1001, 1000]);
    expect(first.items).toHaveLength(20);
    expect(second.items).toHaveLength(20);
    expect(provider.getPage(snapshot, 20, 'All', second.previousCursor!)).toEqual(first);
    expect(provider.getPage(snapshot, 50, 'All').items).toHaveLength(50);
    expect(provider.getPage(snapshot, 100, 'All').items).toHaveLength(55);
    expect(provider.getPage(snapshot, 20, 'other', undefined, {
      startDate: '2026-12-11', endDate: '2026-12-11',
    }).items.map(row => row.id)).toEqual([1001, 1000]);
    expect(provider.getPage(snapshot, 100, 'All', undefined, { endDate: '2026-11-30' }).items.length).toBe(51);
    expect(() => provider.getPage(snapshot, 10, 'All')).toThrow('page size');
    expect(() => provider.getPage(snapshot, 20, 'All', undefined, {
      startDate: '2026-12-11', endDate: '2026-12-10',
    })).toThrow('End date');
  });

  it('ignores malformed cursors and cursors from obsolete filters or snapshots', () => {
    const snapshot = session.resume()!;
    const cursor = provider.getPage(snapshot, 20, 'All').nextCursor!;
    expect(provider.getPage(snapshot, 20, 'All', 'invalid')).toEqual(provider.getPage(snapshot, 20, 'All'));
    expect(provider.getPage(snapshot, 20, 'Poker', cursor)).toEqual(provider.getPage(snapshot, 20, 'Poker'));
    provider.create(snapshot, input);
    const newer = session.resume()!;
    expect(provider.getPage(newer, 20, 'All', cursor)).toEqual(provider.getPage(newer, 20, 'All'));
    expect(() => provider.delete(snapshot, 1)).toThrow('The demo session changed');
    session.exit(session.resume()!);
    session.start();
    expect(provider.getPage(session.resume()!, 20, 'All', cursor))
      .toEqual(provider.getPage(session.resume()!, 20, 'All'));
  });

  it('allows the last record to be removed and rejects the 501st without changing the snapshot', () => {
    const seeded = session.resume()!;
    for (const row of seeded.transactions) provider.delete(session.resume()!, row.id);
    expect(provider.getPage(session.resume()!, 20, 'All')).toEqual({
      items: [], pageSize: 20, previousCursor: null, nextCursor: null,
    });
    for (let i = 0; i < 500; i++) provider.create(session.resume()!, { ...input, timeZone: 'UTC' });
    const full = session.resume()!;
    expect(full.transactions).toHaveLength(500);
    expect(provider.read(full, 1499)?.id).toBe(1499);
    expect(() => provider.create(full, input)).toThrow('transaction limit');
    expect(() => provider.delete(full, 42)).toThrow('does not exist');
    expect(session.resume()).toBe(full);
  });

  it('enforces the UTF-8 snapshot limit atomically before hitting the row limit', () => {
    const notes = '漢'.repeat(500);
    let rejected = false;
    for (let i = 0; i < 500; i++) {
      const current = session.resume()!;
      const persisted = sessionStorage.getItem(DEMO_STORAGE_KEY)!;
      try {
        provider.create(current, { ...input, note: notes });
      } catch (error) {
        expect(error).toMatchObject({ code: 'capacity', message: 'The demo storage limit was reached.' });
        expect(session.resume()).toBe(current);
        expect(sessionStorage.getItem(DEMO_STORAGE_KEY)).toBe(persisted);
        expect(byteLength(persisted)).toBeLessThanOrEqual(MAX_DEMO_BYTES);
        expect(current.transactions.length).toBeLessThan(500);
        rejected = true;
        break;
      }
    }
    expect(rejected).toBe(true);
  });
});

function preparedSession() {
  const session = TestBed.inject(DemoSession);
  session.prepareGoals(seedDemoGoals);
  return session;
}
