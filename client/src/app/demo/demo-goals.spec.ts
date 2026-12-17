import { describe, expect, it } from 'vitest';
import { demoGoalOperations } from './demo-goals';
import { seedDemoGoals } from './demo-goal-seed';
import { validSnapshot, type DemoSnapshot } from './demo-model';

const now = new Date('2028-01-31T12:00:00Z');
const empty: DemoSnapshot = { schemaVersion: 2, datasetVersion: 1, sessionId: 'a'.repeat(32),
  anchor: '2028-01-31', nextId: 1000, version: 1, goals: [], goalContributions: [], transactions: [] };
const definition = { requestId: '10000000-0000-4000-8000-000000000001', name: ' Travel ',
  description: null, targetDate: '2028-04-30', targetAmount: '500.00', category: 'Travel' as const };
const entry = { requestId: '20000000-0000-4000-8000-000000000001', amount: '99.99',
  contributionDate: '2028-01-29', note: ' saved ' };

function fixture(state = empty) {
  let snapshot = state;
  return { op: () => demoGoalOperations(snapshot, data => { snapshot = { ...snapshot, ...data, version: snapshot.version + 1 }; }, 'UTC', now),
    snapshot: () => snapshot };
}

describe('Demo goal ledger', () => {
  it('uses deterministic seeded amounts, counts, dates and featured selection', () => {
    const data = seedDemoGoals('2028-01-31');
    expect(data.goals.map(goal => goal.targetDate)).toEqual(['2028-07-31', '2028-10-31', null]);
    expect(data.goalContributions).toHaveLength(6);
    expect(data.goals[0].createdAtUtc).toBe('2027-12-02T12:00:00.000Z');
    expect(data.goalContributions[0]).toMatchObject({ contributionDate: '2028-01-01', createdAtUtc: '2028-01-01T12:00:00.000Z' });
    const { op } = fixture({ ...empty, ...data });
    expect(op().summary()).toMatchObject({ activeCount: 2, overdueCount: 0, completedCount: 1,
      featuredGoal: { name: 'Emergency fund', savedAmount: '75.00', remainingAmount: '225.00', progressPercent: '25.00' } });
    expect(op().list().items.map(g => [g.name,g.savedAmount]).sort()).toEqual([
      ['Emergency fund','75.00'],['Technology','150.00'],['Travel','200.00'],
    ]);
  });

  it('normalizes, replays a creation, rounds correctly, overfunds and reopens after correction', () => {
    const { op, snapshot } = fixture();
    const goal = op().create(definition);
    expect(op().create({ ...definition, name: 'Travel' })).toEqual(goal);
    expect(() => op().create({ ...definition, name: 'Other' })).toThrow(expect.objectContaining({ status: 409 }));
    const first = op().createContribution(goal.id, entry, '1');
    expect(first.goal).toMatchObject({ savedAmount: '99.99', remainingAmount: '400.01', progressPercent: '20.00',
      requiredMonthlySavings: '133.34', daysRemaining: 90, version: '2' });
    expect(op().createContribution(goal.id, entry, '1')).toEqual(first);
    expect(snapshot().version).toBe(3);
    const full = op().updateContribution(goal.id, first.contribution.id, { ...entryWithoutKey(), amount: '510.00' }, '2');
    expect(full.goal).toMatchObject({ savedAmount: '510.00', remainingAmount: '0.00', status: 'Completed', progressPercent: '100.00' });
    const reopened = op().updateContribution(goal.id, first.contribution.id, entryWithoutKey(), '3');
    expect(reopened.goal.status).toBe('Active');
    expect(() => op().createContribution(goal.id, entry, '1')).toThrow(expect.objectContaining({ error: { code: 'request_id_conflict' } }));
    expect(op().deleteContribution(goal.id, first.contribution.id, '4').savedAmount).toBe('0.00');
    expect(Object.keys(snapshot().goalContributions[0]).sort()).toEqual(['deletedAtUtc','goalId','id','requestId']);
    expect(op().history(goal.id).items).toEqual([]);
    expect(() => op().getContribution(goal.id, first.contribution.id)).toThrow(expect.objectContaining({ status: 404 }));
    expect(() => op().createContribution(goal.id, entry, '5')).toThrow(expect.objectContaining({ status: 409 }));
    op().delete(goal.id, '5');
    expect(snapshot().goalContributions).toEqual([]);
  });

  it('binds history to its goal and version, and compares strong preconditions', () => {
    const { op } = fixture();
    const goal = op().create(definition);
    op().createContribution(goal.id, entry, '1');
    op().createContribution(goal.id, { ...entry, requestId: crypto.randomUUID(), contributionDate: '2028-01-30' }, '2');
    const page = op().history(goal.id, undefined, 1);
    expect(page.items[0].contributionDate).toBe('2028-01-30');
    expect(op().history(goal.id, page.nextCursor!, 1).items[0].contributionDate).toBe('2028-01-29');
    expect(() => op().update(goal.id, goalWithoutKey(), '2')).toThrow(expect.objectContaining({ status: 412 }));
    expect(() => op().update(goal.id, goalWithoutKey(), '03')).toThrow(expect.objectContaining({ status: 400 }));
    expect(op().update(goal.id, goalWithoutKey(), '3').version).toBe('3');
    op().update(goal.id, { ...goalWithoutKey(), name: 'Edited' }, '3');
    expect(() => op().history(goal.id, page.nextCursor!, 1)).toThrow(expect.objectContaining({ error: { code: 'history_changed' } }));
  });

  it('enforces ten goals and fifty lifetime entries including deletion markers', () => {
    const { op } = fixture();
    const goal = op().create(definition);
    for (let i=0;i<9;i++) op().create({ ...definition, requestId: crypto.randomUUID() });
    expect(() => op().create({ ...definition, requestId: crypto.randomUUID() })).toThrow(expect.objectContaining({ error: { code: 'goal_limit' } }));
    for (let i=1;i<=50;i++) op().createContribution(goal.id, { ...entry, requestId: crypto.randomUUID() }, String(i));
    op().deleteContribution(goal.id, op().history(goal.id).items[0].id, '51');
    expect(() => op().createContribution(goal.id, { ...entry, requestId: crypto.randomUUID() }, '52'))
      .toThrow(expect.objectContaining({ error: { code: 'contribution_limit' } }));
  });

  it('rejects fractional amounts, unrelated fields, duplicate identity and invalid ownership links', () => {
    const { op } = fixture();
    expect(() => op().create({ ...definition, targetAmount: '1.001' })).toThrow(expect.objectContaining({ status: 400 }));
    expect(() => op().create({ ...definition, amount: '1.00' } as typeof definition)).toThrow(expect.objectContaining({ status: 400 }));
    const seeded = seedDemoGoals(empty.anchor);
    const state = { ...empty, ...seeded, anchor: '2024-01-31' };
    expect(validSnapshot(state)).toBe(true);
    expect(validSnapshot({ ...state, goals: [...state.goals,state.goals[0]] })).toBe(false);
    expect(validSnapshot({ ...state, goalContributions: state.goalContributions.map(x=>({...x,goalId:crypto.randomUUID()})) })).toBe(false);
  });
});

function goalWithoutKey() {
  const { requestId, ...body } = definition;
  return body;
}

function entryWithoutKey() {
  const { requestId, ...body } = entry;
  return body;
}
