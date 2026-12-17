import { goalText } from '../utils/goal-text';
import type { GoalCategory } from '../services/financial-goals.models';
import { GOAL_CATEGORIES } from '../services/financial-goals.models';
import { isSupportedCalendarDate } from '../utils/calendar-date';

export const MAX_DEMO_GOALS = 10;
export const MAX_DEMO_GOAL_ENTRIES = 50;
export const GOAL_MAX_VERSION = 9223372036854775807n;

interface Identity { id: string; requestId: string }
interface ClockFields { createdAtUtc: string; updatedAtUtc: string | null }
export interface DemoGoal extends Identity, ClockFields {
  name: string;
  description: string | null;
  category: GoalCategory;
  targetCents: number;
  targetDate: string | null;
  version: string;
}
export interface DemoGoalEntry extends Identity, ClockFields {
  goalId: string;
  amountCents: number;
  contributionDate: string;
  note: string | null;
}
export interface DemoGoalMarker extends Identity { goalId: string; deletedAtUtc: string }
export interface DemoGoalData {
  goals: readonly DemoGoal[];
  goalContributions: readonly (DemoGoalEntry | DemoGoalMarker)[];
}

export const goalUuid = (value: unknown): value is string => typeof value === 'string' &&
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(value) && value !== '00000000-0000-0000-0000-000000000000';
export const goalDay = (day: unknown): day is string => typeof day === 'string' &&
  day >= '2000-01-01' && day <= '2100-12-31' && isSupportedCalendarDate(day);
export const goalVersion = (version: unknown): version is string => typeof version === 'string' &&
  /^[1-9][0-9]{0,18}$/.test(version) && BigInt(version) <= GOAL_MAX_VERSION;
export const goalTextValid = (text: unknown, limit: number): text is string => typeof text === 'string' &&
  text.length <= limit * 2 && !!text && text === goalText(text) &&
  !/[\u0000\uD800-\uDFFF]/u.test(text) && [...text].length <= limit;

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function keys(value: Record<string, unknown>, expected: string): boolean {
  const keys = expected.split(' ');
  return Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function instant(value: unknown): value is string {
  if (typeof value !== 'string' || value.length !== 24) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString() === value;
}

function clock(value: Record<string, unknown>): boolean {
  const { createdAtUtc, updatedAtUtc } = value;
  return instant(createdAtUtc) && (updatedAtUtc === null || (instant(updatedAtUtc) && updatedAtUtc >= createdAtUtc));
}

function cents(value: unknown, max: number): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= max;
}

export function validDemoGoals(value: Record<string, unknown>): boolean {
  const { goals, goalContributions } = value;
  if (!Array.isArray(goals) || goals.length > MAX_DEMO_GOALS || !Array.isArray(goalContributions) ||
      goalContributions.length > MAX_DEMO_GOALS * MAX_DEMO_GOAL_ENTRIES) return false;
  const counts = new Map<string, number>();
  const goalKeys = new Set<string>();
  for (const goal of goals) {
    if (!object(goal) || !keys(goal, 'id requestId name description category targetCents targetDate version createdAtUtc updatedAtUtc') ||
        !goalUuid(goal['id']) || counts.has(goal['id']) || !goalUuid(goal['requestId']) || goalKeys.has(goal['requestId']) ||
        !goalTextValid(goal['name'], 80) || !(goal['description'] === null || goalTextValid(goal['description'], 500)) ||
        !GOAL_CATEGORIES.includes(goal['category'] as GoalCategory) || !cents(goal['targetCents'], 100_000_000) ||
        !(goal['targetDate'] === null || goalDay(goal['targetDate'])) || !goalVersion(goal['version']) || !clock(goal))
      return false;
    counts.set(goal['id'], 0);
    goalKeys.add(goal['requestId']);
  }
  const ids = new Set<string>(), requests = new Set<string>();
  for (const entry of goalContributions) {
    if (!object(entry) || !goalUuid(entry['id']) || ids.has(entry['id']) || !goalUuid(entry['requestId']) ||
        !goalUuid(entry['goalId'])) return false;
    const goal = entry['goalId'];
    const count = counts.get(goal);
    const request = goal + entry['requestId'];
    if (count === undefined || count >= MAX_DEMO_GOAL_ENTRIES || requests.has(request)) return false;
    if (Object.hasOwn(entry, 'deletedAtUtc')) {
      if (!keys(entry, 'id goalId requestId deletedAtUtc') || !instant(entry['deletedAtUtc'])) return false;
    } else if (!keys(entry, 'id goalId requestId amountCents contributionDate note createdAtUtc updatedAtUtc') ||
        !cents(entry['amountCents'], 10_000_000) || !goalDay(entry['contributionDate']) || !clock(entry) ||
        !(entry['note'] === null || goalTextValid(entry['note'], 120))) return false;
    ids.add(entry['id']);
    requests.add(request);
    counts.set(goal, count + 1);
  }
  return true;
}
