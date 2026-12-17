import { DemoGoalData, validDemoGoals } from './demo-goal-model';
import { isSupportedCalendarDate } from '../utils/calendar-date';

export const DEMO_SCHEMA_VERSION = 2;
export const DEMO_DATASET_VERSION = 1;
export const MAX_DEMO_RECORDS = 500;
export const MAX_DEMO_BYTES = 512 * 1024;
export const FIRST_LOCAL_ID = 1000;
export const MAX_LOCAL_ID = 2_147_483_647;
export const DEMO_TYPES = ['Win', 'Loss'] as const;
export const DEMO_CATEGORIES = ['SportsBetting', 'Casino', 'Slots', 'Poker', 'Other'] as const;

export interface DemoTransaction {
  readonly id: number;
  readonly amountCents: number;
  readonly type: typeof DEMO_TYPES[number];
  readonly category: typeof DEMO_CATEGORIES[number];
  readonly day: string;
  readonly note: string | null;
  readonly timeZone: string;
  readonly createdAt: string;
  readonly updatedAt: string | null;
}

export interface DemoSnapshot extends DemoGoalData {
  readonly schemaVersion: typeof DEMO_SCHEMA_VERSION;
  readonly datasetVersion: typeof DEMO_DATASET_VERSION;
  readonly sessionId: string;
  readonly anchor: string;
  readonly version: number;
  readonly nextId: number;
  readonly transactions: readonly DemoTransaction[];
}

export type LegacyDemoSnapshot = Omit<DemoSnapshot, keyof DemoGoalData | 'schemaVersion'> & { schemaVersion: 1 };

export type DemoCheckpoint = Pick<DemoSnapshot, 'sessionId' | 'version'>;

export function byteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

export function demoEnum<T extends string>(choices: readonly T[], value: unknown): T | undefined {
  return typeof value === 'string'
    ? choices.find(choice => choice.toLowerCase() === value.toLowerCase())
    : undefined;
}

export function dayInZone(now: Date, zone: unknown, formats?: Map<string, Intl.DateTimeFormat>): string | null {
  if (typeof zone !== 'string' || zone.length > 100 || !/^[A-Za-z][A-Za-z0-9_+/-]*$/.test(zone)) {
    return null;
  }
  try {
    if (zone === 'UTC') return now.toISOString().slice(0, 10);
    const formatter = formats?.get(zone) ?? new Intl.DateTimeFormat('en', {
      timeZone: zone, calendar: 'iso8601', numberingSystem: 'latn',
      year: 'numeric', month: '2-digit', day: '2-digit',
    });
    formats?.set(zone, formatter);
    const parts = formatter.formatToParts(now);
    const part = (name: Intl.DateTimeFormatPartTypes) => parts.find(item => item.type === name)?.value;
    return `${part('year')?.padStart(4, '0')}-${part('month')}-${part('day')}`;
  } catch {
    return null;
  }
}

function exactKeys(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function integer(value: unknown, minimum: number, maximum: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= minimum && value <= maximum;
}

function isDay(value: unknown): value is string {
  return typeof value === 'string' && isSupportedCalendarDate(value);
}

function instant(value: unknown): value is string {
  if (typeof value !== 'string' || value.length !== 24) return false;
  const time = new Date(value);
  return Number.isFinite(time.getTime()) && time.toISOString() === value;
}

function validRecord(value: unknown, formats: Map<string, Intl.DateTimeFormat>): value is DemoTransaction {
  if (!exactKeys(value, [
    'id', 'amountCents', 'type', 'category', 'day', 'note', 'timeZone', 'createdAt', 'updatedAt',
  ])) return false;

  if (!integer(value['id'], 1, MAX_LOCAL_ID) || !integer(value['amountCents'], 1, 10_000_000) ||
      !DEMO_TYPES.some(type => type === value['type']) ||
      !DEMO_CATEGORIES.some(category => category === value['category']) || !isDay(value['day']) ||
      !(value['note'] === null || (typeof value['note'] === 'string' && value['note'].length > 0 &&
          value['note'].length <= 500 && value['note'] === value['note'].trim())) ||
      !instant(value['createdAt']) || !(value['updatedAt'] === null ||
        (instant(value['updatedAt']) && value['updatedAt'] >= value['createdAt']))) {
    return false;
  }
  const today = dayInZone(new Date(value['updatedAt'] ?? value['createdAt']), value['timeZone'], formats);
  return today !== null && value['day'] <= today;
}

export function validSnapshot(value: unknown): value is DemoSnapshot {
  return validState(value, DEMO_SCHEMA_VERSION);
}

export function validLegacySnapshot(value: unknown): value is LegacyDemoSnapshot {
  return validState(value, 1);
}

function validState(value: unknown, version: 1 | 2): boolean {
  const keys = ['schemaVersion', 'datasetVersion', 'sessionId', 'anchor', 'version', 'nextId', 'transactions'];
  if (version === 2) keys.push('goals', 'goalContributions');
  if (!exactKeys(value, keys)) return false;

  const records = value['transactions'];
  const nextId = value['nextId'];
  const anchor = value['anchor'];
  if (value['schemaVersion'] !== version || value['datasetVersion'] !== DEMO_DATASET_VERSION ||
      typeof value['sessionId'] !== 'string' || !/^[0-9a-f]{32}$/.test(value['sessionId']) ||
      !isDay(anchor) || anchor < '0003-01-01' ||
      anchor > new Date(Date.now() + 14 * 3_600_000).toISOString().slice(0, 10) ||
      !integer(value['version'], 1, Number.MAX_SAFE_INTEGER) ||
      !integer(nextId, FIRST_LOCAL_ID, MAX_LOCAL_ID + 1) ||
      !Array.isArray(records) || records.length > MAX_DEMO_RECORDS) return false;

  const ids = new Set<number>();
  const formats = new Map<string, Intl.DateTimeFormat>();
  for (const record of records) {
    if (!validRecord(record, formats) || record.id >= nextId || ids.has(record.id) ||
        (record.id < FIRST_LOCAL_ID && !isSeedId(record.id))) return false;
    ids.add(record.id);
  }
  return version === 1 || validDemoGoals(value);
}

const seedMonthSizes = [4, 2, 0, 3] as const;

function seedMonthSize(monthIndex: number): number {
  return monthIndex === 23 ? 2 : seedMonthSizes[monthIndex % seedMonthSizes.length];
}

function isSeedId(id: number): boolean {
  const monthIndex = Math.floor(id / 10);
  const slot = id % 10;
  return monthIndex <= 23 && slot >= 1 && slot <= seedMonthSize(monthIndex);
}

export function freezeSnapshot(snapshot: DemoSnapshot): DemoSnapshot {
  for (const rows of [snapshot.transactions, snapshot.goals, snapshot.goalContributions]) {
    for (const record of rows) Object.freeze(record);
    Object.freeze(rows);
  }
  return Object.freeze(snapshot);
}
