import { goalText } from '../utils/goal-text';
import { HttpErrorResponse } from '@angular/common/http';
import type { CreateFinancialGoalDto, CreateGoalContributionDto, FinancialGoalDto, UpdateFinancialGoalDto, UpdateGoalContributionDto } from '../services/financial-goals.models';
import { GOAL_CATEGORIES } from '../services/financial-goals.models';
import { anchoredMonth } from '../utils/calendar-date';
import {
  type DemoGoal, type DemoGoalEntry, type DemoGoalData, GOAL_MAX_VERSION, MAX_DEMO_GOALS, MAX_DEMO_GOAL_ENTRIES,
  goalDay, goalTextValid, goalUuid, goalVersion,
} from './demo-goal-model';
import { dayInZone, type DemoSnapshot } from './demo-model';
import { formatCents, roundRatio } from './demo-money';

type Commit = (data: DemoGoalData) => void;

function fail(status: number, code: string, field?: string): never {
  throw new HttpErrorResponse({ status, error: {
    code, ...(field ? { errors: { [field]: ['Enter a valid ' + field + '.'] } } : {}),
  } });
}

function bad(field: string): never { return fail(400, 'invalid_request', field); }
function missing(): never { return fail(404, 'resource_not_found'); }
function id(value: string) { return typeof value === 'string' ? value.toLowerCase() : ''; }

function text(value: unknown, limit: number, field: string, optional = false): string | null {
  if (value == null && optional) return null;
  if (typeof value !== 'string') return bad(field);
  const normalized = goalText(value);
  if (!normalized && optional) return null;
  return goalTextValid(normalized, limit) ? normalized : bad(field);
}

function amount(value: string, cap: number, field: string) {
  if (typeof value !== 'string' || value.length > 10 || !/^(?:0|[1-9][0-9]*)\.[0-9]{2}$/.test(value) ||
      value.trim() !== value) return bad(field);
  const cents = Number(value.replace('.', ''));
  return cents > 0 && cents <= cap ? cents : bad(field);
}

function goalInput(input: UpdateFinancialGoalDto) {
  const { category, targetDate = null } = input;
  if (!GOAL_CATEGORIES.includes(category)) bad('category');
  if (targetDate !== null && !goalDay(targetDate)) bad('targetDate');
  return {
    name: text(input.name, 80, 'name')!, description: text(input.description, 500, 'description', true),
    category, targetCents: amount(input.targetAmount, 100_000_000, 'targetAmount'), targetDate,
  };
}

function entryInput(input: UpdateGoalContributionDto) {
  if (!goalDay(input.contributionDate)) bad('contributionDate');
  return { amountCents: amount(input.amount, 10_000_000, 'amount'),
    contributionDate: input.contributionDate, note: text(input.note, 120, 'note', true) };
}

function request(value: string) {
  const normalized = id(value);
  return goalUuid(normalized) ? normalized : bad('requestId');
}

function checkFields(value: object, fields: string[]) {
  if (!value || Array.isArray(value) || Object.keys(value).some(key => !fields.includes(key))) bad('request');
}

const goalFields = ['name', 'description', 'category', 'targetAmount', 'targetDate'];
const entryFields = ['amount', 'note', 'contributionDate'];
const same = <T extends object>(row: T, patch: Partial<T>) =>
  Object.keys(patch).every(key => row[key as keyof T] === patch[key as keyof T]);
const ordered = (a: string, b: string) => a === b ? 0 : a > b ? -1 : 1;
const Active = (entry: DemoGoalData['goalContributions'][number]): entry is DemoGoalEntry => !('deletedAtUtc' in entry);

function presentEntry({ id, goalId, amountCents, contributionDate, note, createdAtUtc, updatedAtUtc }: DemoGoalEntry) {
  return { id, goalId, amount: formatCents(BigInt(amountCents)), contributionDate, note,
    createdAtUtc, updatedAtUtc, currency: 'EUR' as const };
}

function version(expected: string, goal?: DemoGoal) {
  if (expected == null || expected === '') fail(428, 'precondition_required');
  if (!goalVersion(expected)) fail(400, 'invalid_precondition');
  if (goal && expected !== goal.version) fail(412, 'version_conflict');
}

function newer(goal: DemoGoal, patch: Partial<DemoGoal> = {}): DemoGoal {
  if (BigInt(goal.version) === GOAL_MAX_VERSION) fail(409, 'version_limit');
  return { ...goal, ...patch, version: (BigInt(goal.version) + 1n).toString() };
}

export function demoGoalOperations(snapshot: DemoSnapshot, commit: Commit, zone = 'UTC', now = new Date()) {
  const today = dayInZone(now, zone) ?? fail(400, 'invalid_time_zone', 'timeZone');
  const nowUtc = now.toISOString();
  const goalRows = snapshot.goals;
  const entries = snapshot.goalContributions;
  const get = (goalId: string) => goalRows.find(goal => goal.id === id(goalId)) ?? missing();
  const rows = (goal: DemoGoal) => entries.filter(item => item.goalId === goal.id);
  const getEntry = (goal: DemoGoal, entryId: string) =>
    rows(goal).filter(Active).find(item => item.id === id(entryId)) ?? missing();
  const replace = (goal: DemoGoal) => goalRows.map(row => row.id === goal.id ? goal : row);

  function present(goal: DemoGoal, all = entries): FinancialGoalDto {
    const { id, name, category, targetDate, description, createdAtUtc, updatedAtUtc, version } = goal;
    const target = BigInt(goal.targetCents);
    const saved = all.filter(item => item.goalId === id).filter(Active)
      .reduce((sum, item) => sum + BigInt(item.amountCents), 0n);
    const remaining = saved < target ? target - saved : 0n;
    const daysRemaining = targetDate === null ? null : (Date.parse(targetDate) - Date.parse(today)) / 86_400_000;
    const status = remaining === 0n ? 'Completed' : (daysRemaining ?? 0) < 0 ? 'Overdue' : 'Active';
    const progress = roundRatio(saved * 10000n, target, 'away');
    let requiredMonthlySavings = remaining === 0n ? '0.00' : null;
    if (remaining > 0n && targetDate && status === 'Active') {
      const month = (day: string) => Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7));
      const span = month(targetDate) - month(today);
      const months = BigInt(Math.max(1, span - Number(anchoredMonth(today, span) > targetDate)));
      requiredMonthlySavings = formatCents((remaining + months - 1n) / months);
    }
    return { id, name, category, targetDate, description, createdAtUtc, updatedAtUtc, version, status,
      targetAmount: formatCents(target), savedAmount: formatCents(saved), remainingAmount: formatCents(remaining),
      progressPercent: formatCents(remaining === 0n ? 10000n : progress > 9999n ? 9999n : progress),
      daysRemaining, asOfDate: today, currency: 'EUR', requiredMonthlySavings,
    };
  }

  function store(goal: DemoGoal, data: DemoGoalData['goalContributions'] = entries) {
    commit({ goals: replace(goal), goalContributions: data });
    return present(goal, data);
  }

  function recency(a: FinancialGoalDto, b: FinancialGoalDto) {
    return ordered(a.createdAtUtc, b.createdAtUtc) || ordered(a.id, b.id);
  }

  const list = () => goalRows.map(goal => present(goal)).sort((a, b) =>
    Number(a.status === 'Completed') - Number(b.status === 'Completed') || recency(a, b));

  return {
    list: () => ({ items: list() }),
    get: (goalId: string) => present(get(goalId)),
    summary: () => {
      const items = list();
      const incomplete = items.filter(item => item.status !== 'Completed');
      const eligible = incomplete.filter(item => item.targetDate && item.targetDate >= today)
        .sort((a, b) => ordered(b.targetDate!, a.targetDate!) || recency(a, b));
      return { activeCount: incomplete.length, overdueCount: incomplete.filter(item => item.status === 'Overdue').length,
        completedCount: items.length - incomplete.length, featuredGoal: eligible[0] ?? incomplete[0] ?? null, asOfDate: today };
    },
    create: (input: CreateFinancialGoalDto) => {
      checkFields(input, [...goalFields, 'requestId']);
      const requestId = request(input.requestId), data = goalInput(input);
      const found = goalRows.find(row => row.requestId === requestId);
      if (found) {
        if (found.updatedAtUtc || !same(found, data)) fail(409, 'request_id_conflict');
        return present(found);
      }
      if (goalRows.length >= MAX_DEMO_GOALS) fail(409, 'goal_limit');
      const goal = { ...data, id: crypto.randomUUID(), requestId, createdAtUtc: nowUtc, updatedAtUtc: null, version: '1' };
      commit({ goals: [...goalRows, goal], goalContributions: entries });
      return present(goal);
    },
    update: (goalId: string, input: UpdateFinancialGoalDto, expected: string) => {
      const goal = get(goalId);
      checkFields(input, goalFields);
      const data = goalInput(input);
      version(expected, goal);
      return same(goal, data) ? present(goal) : store(newer(goal, { ...data, updatedAtUtc: nowUtc }));
    },
    delete: (goalId: string, expected: string) => {
      const goal = get(goalId);
      version(expected, goal);
      commit({ goals: goalRows.filter(row => row !== goal), goalContributions: entries.filter(item => item.goalId !== goal.id) });
    },
    history: (goalId: string, cursor?: string, pageSize = 20) => {
      const goal = get(goalId);
      if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 50) fail(400, 'invalid_cursor');
      const sorted = rows(goal).filter(Active).sort((a, b) =>
        ordered(a.contributionDate, b.contributionDate) || ordered(a.id, b.id));
      const scope = [snapshot.sessionId, goal.id, pageSize].join('.');
      let start = 0;
      if (cursor !== undefined) {
        const [session, parent, size, lastVersion, key, extra] = cursor.split('.');
        if (extra !== undefined || [session, parent, size].join('.') !== scope || !goalVersion(lastVersion) ||
            !goalUuid(key) || cursor.length > 400) fail(400, 'invalid_cursor');
        if (lastVersion !== goal.version) fail(409, 'history_changed');
        start = sorted.findIndex(row => row.id === key) + 1;
        if (!start) fail(400, 'invalid_cursor');
      }
      const page = sorted.slice(start, start + pageSize);
      return { items: page.map(presentEntry), goalVersion: goal.version,
        nextCursor: start + pageSize < sorted.length ? [scope, goal.version, page.at(-1)!.id].join('.') : null };
    },
    getContribution: (goalId: string, entryId: string) => presentEntry(getEntry(get(goalId), entryId)),
    createContribution: (goalId: string, input: CreateGoalContributionDto, expected: string) => {
      const goal = get(goalId);
      checkFields(input, [...entryFields, 'requestId']);
      const requestId = request(input.requestId), data = entryInput(input);
      version(expected);
      const current = rows(goal);
      const found = current.find(row => row.requestId === requestId);
      if (found) {
        if (!Active(found) || found.updatedAtUtc || !same(found, data)) return fail(409, 'request_id_conflict');
        return { goal: present(goal), contribution: presentEntry(found) };
      }
      version(expected, goal);
      if (data.contributionDate > today) bad('contributionDate');
      if (current.length >= MAX_DEMO_GOAL_ENTRIES) fail(409, 'contribution_limit');
      const entry = { ...data, id: crypto.randomUUID(), goalId: goal.id, requestId, createdAtUtc: nowUtc, updatedAtUtc: null };
      return { goal: store(newer(goal), [...entries, entry]), contribution: presentEntry(entry) };
    },
    updateContribution: (goalId: string, entryId: string, input: UpdateGoalContributionDto, expected: string) => {
      const goal = get(goalId), entry = getEntry(goal, entryId);
      checkFields(input, entryFields);
      const data = entryInput(input);
      version(expected, goal);
      if (same(entry, data)) return { goal: present(goal), contribution: presentEntry(entry) };
      if (data.contributionDate > today) bad('contributionDate');
      const updated = { ...entry, ...data, updatedAtUtc: nowUtc };
      return { goal: store(newer(goal), entries.map(item => item === entry ? updated : item)), contribution: presentEntry(updated) };
    },
    deleteContribution: (goalId: string, entryId: string, expected: string) => {
      const goal = get(goalId), entry = getEntry(goal, entryId);
      version(expected, goal);
      const { id, goalId: parent, requestId } = entry;
      return store(newer(goal), entries.map(item => item === entry ?
        { id, goalId: parent, requestId, deletedAtUtc: nowUtc } : item));
    },
  };
}
