import { describe, expect, it } from 'vitest';
import { type InsightsData, insightReport } from '../insights/insights-engine';
import { demoInsights } from './demo-insights';
import type { DemoSnapshot, DemoTransaction } from './demo-model';

const now = new Date('2028-03-16T12:00:00Z');
const entry = (day: string, type: 'Loss' | 'Win', amountCents: number, id: number): DemoTransaction =>
  ({ id, day, type, amountCents, category: 'Casino', timeZone: 'UTC', note: null,
    createdAt: now.toISOString(), updatedAt: null });
const snapshot: DemoSnapshot = { schemaVersion: 2, datasetVersion: 1, sessionId: 'fixture', anchor: '2028-03-16',
  version: 1, nextId: 1000, goals: [], goalContributions: [],
  transactions: [entry('2028-02-01', 'Loss', 12000, 1), entry('2028-02-05', 'Loss', 8000, 2),
    entry('2028-02-06', 'Loss', 4000, 3), entry('2028-02-29', 'Win', 10000, 4), entry('2028-03-01', 'Loss', 99900, 5)] };

describe('Demo insights input parity', () => {
  it('matches the isolated PostgreSQL leap-month reference for equivalent records', () => {
    const demo = demoInsights(snapshot, 'UTC', now);
    const reference: InsightsData = { currency: 'EUR', asOfDate: '2028-03-16', latestRecordedDay: '2028-03-01',
      currentMonthExcluded: 0, activity: [{ month: '2028-02', grossLosses: '240.00', wins: '100.00',
        weekendLosses: '120.00', transactions: 4, losses: 3, days: 4, lossDays: 3, excluded: 0 }],
      contributions: [], featuredGoal: null, completedGoals: 0,
      baseline: { currency: 'EUR', asOfDate: '2028-03-16', startDate: '2027-03-01', endDate: '2028-02-29',
        monthCount: 12, validTransactionCount: 4, invalidInRangeCount: 0, undatedCount: 0,
        grossLosses: '240.00', wins: '100.00', monthlyBaseline: '11.67', status: 'Available' } };
    expect(demo).toEqual(reference);
    expect(insightReport(demo)).toEqual(insightReport(reference));
  });

  it('counts corrected contributions by recorded date and excludes deletion markers', () => {
    const goal = { id: 'goal', requestId: 'goal-request', name: 'Emergency', category: 'EmergencyFund' as const,
      targetCents: 30000, description: null, targetDate: null, version: '1',
      createdAtUtc: now.toISOString(), updatedAtUtc: null };
    const active = { id: 'entry', requestId: 'entry-request', goalId: goal.id, amountCents: 3001,
      contributionDate: '2028-02-29', note: null, createdAtUtc: now.toISOString(), updatedAtUtc: now.toISOString() };
    const removed = { id: 'removed', requestId: 'removed-request', goalId: goal.id, deletedAtUtc: now.toISOString() };
    const base = { ...snapshot, goals: [goal], goalContributions: [active, removed] };
    const first = demoInsights(base, 'UTC', now);
    expect(first.contributions).toEqual([{ month: '2028-02', amount: '30.01', goals: 1 }]);
    expect(first.featuredGoal?.remainingAmount).toBe('269.99');
    const changed = demoInsights({ ...base, goalContributions: [{ ...active, contributionDate: '2028-01-31' }, removed] },
      'UTC', now);
    expect(changed.contributions).toEqual([{ month: '2028-01', amount: '30.01', goals: 1 }]);
    expect(insightReport(changed).contribution).toBeNull();
    expect(demoInsights({ ...base, goalContributions: [removed] }, 'UTC', now).contributions).toEqual([]);
  });

  it('recomputes after transaction edits without modifying the source', () => {
    const prior = demoInsights(snapshot, 'UTC', now);
    const edited = { ...snapshot, transactions: [entry('2028-02-01', 'Loss', 12001, 1), ...snapshot.transactions.slice(1)] };
    expect(demoInsights(edited, 'UTC', now).activity[0].grossLosses).toBe('240.01');
    expect(prior.activity[0].grossLosses).toBe('240.00');
    expect(snapshot.transactions[0].amountCents).toBe(12000);
  });
});
