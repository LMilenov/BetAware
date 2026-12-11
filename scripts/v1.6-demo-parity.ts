import { demoAnalytics } from '../client/src/app/demo/demo-analytics';
import { demoAlternatives, demoDashboard, demoInvestments } from '../client/src/app/demo/demo-financial';
import type { DemoTransaction } from '../client/src/app/demo/demo-model';
import { generateDemoTransactions } from '../client/src/app/demo/demo-seed';

const anchor = '2026-12-11';
const seed = generateDemoTransactions(anchor);
const zones = ['UTC', 'Europe/Sofia', 'America/New_York', 'Asia/Tokyo'];
const record = (amountCents: number, id = 1000, day = '2026-10-25',
  type: DemoTransaction['type'] = 'Loss'): DemoTransaction => ({
  id, amountCents, day, type, category: 'Other', note: null, timeZone: 'UTC',
  createdAt: day + 'T12:00:00.000Z', updatedAt: null,
});
const cases = [
  { name: 'control', records: seed, periods: [
    ['2025-01-01', anchor], ['2026-10-01', '2026-10-31'], ['2026-11-01', '2026-11-30'],
    ['2026-10-01', anchor], ['2026-12-03', '2026-12-03'], ['2022-01-01', anchor],
    ['2026-03-08', '2026-03-09'], ['2026-10-25', '2026-10-26'], ['2026-11-01', '2026-11-02'],
  ] },
  { name: 'empty', records: [], periods: [['2026-10-01', '2026-11-30']] },
  { name: 'wins-only', records: [record(1, 1000, '2026-10-10', 'Win')], periods: [['2026-10-01', '2026-10-31']] },
  { name: 'loss-only', records: [record(1000), record(1, 1001)], periods: [['2026-10-01', '2026-11-30']] },
  { name: 'leap-rollover', records: [
    record(1, 1000, '2023-12-31'), record(100, 1001, '2024-01-01', 'Win'),
    record(299, 1002, '2024-02-29'), record(1000, 1003, '2024-03-01', 'Win'),
  ], periods: [['2023-12-31', '2024-03-01'], ['2024-02-01', '2024-02-29']] },
  { name: 'day-boundaries', records: [
    record(1200, 1000, '2026-03-07'), record(100, 1001, '2026-03-08', 'Win'),
    record(200, 1002, '2026-03-09'), record(300, 1003, '2026-03-29'),
    record(1000, 1004, '2026-10-24'), record(2500, 1005, '2026-10-25', 'Win'),
    record(3000, 1006, '2026-10-26'), record(2500, 1007, '2026-11-01'),
  ], periods: [
    ['2026-03-08', '2026-03-08'], ['2026-03-28', '2026-03-30'],
    ['2026-10-25', '2026-10-25'], ['2026-10-31', '2026-11-02'],
  ] },
  { name: 'rounding', records: [
    record(1, 1000, '2026-09-10'), record(2500, 1001, '2026-08-02'),
    record(3200, 1002, '2026-10-25'), record(3199, 1003, '2026-11-01'),
  ], periods: [['2026-09-01', '2026-10-31'], ['2026-11-01', '2026-11-30']] },
  { name: 'max', records: Array.from({ length: 500 }, (_, index) =>
    record(10_000_000, 1000 + index)), periods: [['2026-10-01', '2026-10-31']] },
  ...[999, 1000, 1001, 2499, 2500, 2501, 4999, 5000, 5001, 9999, 10_000, 10_001, 12_345, 20_000, 20_001]
    .map(cents => ({ name: `boundary-${cents}`, records: [record(cents)], periods: [] })),
];

const mutation = record(6041, 1000, '2026-12-10');
cases.push(
  { name: 'after-create', records: [...seed, mutation], periods: [['2026-10-01', anchor]] },
  { name: 'after-update', records: [...seed, { ...mutation, amountCents: 3200, type: 'Win' }],
    periods: [['2026-10-01', anchor]] },
  { name: 'after-delete', records: seed, periods: [['2026-10-01', anchor]] },
);

function query(path: string, values: Record<string, string>) {
  return `${path}?${new URLSearchParams(values)}`;
}

const fixture = cases.map(({ name, records, periods }) => {
  const request = (path: string, result: unknown) => ({ path, result });
  return { name, records, requests: [
    request('/api/investments/horizons', demoInvestments(records)),
    request('/api/alternatives/catalog', demoAlternatives(records)),
    request('/api/dashboard?years=50', demoDashboard(records, 50)),
    ...(name === 'control' ? [
      request(query('/api/dashboard', { startDate: '2025-01-01', endDate: anchor, years: '1' }),
        demoDashboard(records, 1, '2025-01-01', anchor)),
      request(query('/api/dashboard', { startDate: '2026-10-01', endDate: anchor, years: '1' }),
        demoDashboard(records, 1, '2026-10-01', anchor)),
    ] : []),
    ...periods.flatMap(([startDate, endDate]) => zones.map(timeZone => {
      const period = { startDate, endDate };
      // Verify the same DTO in each zone. Use a fixed test clock just beyond the fixture.
      return request(query('/api/analytics', { ...period, timeZone }),
        demoAnalytics(records, period, timeZone, new Date('2026-12-12T12:00:00Z')));
    })),
  ] };
});
console.log(JSON.stringify(fixture));
