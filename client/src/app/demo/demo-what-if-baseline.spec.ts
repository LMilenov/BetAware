import { describe, expect, it } from 'vitest';
import { demoWhatIfBaseline } from './demo-what-if-baseline';
import type { DemoTransaction } from './demo-model';

const row = (day: string, amountCents: number, type: 'Loss' | 'Win' = 'Loss') =>
  ({ day, amountCents, type } as DemoTransaction);
const today = '2028-03-01';

describe('Demo historical baseline', () => {
  it('preserves calendar boundaries, exact totals and exclusion counts', () => {
    expect(demoWhatIfBaseline([
      row('2027-03-01', 150000), row('2028-02-29', 30000, 'Win'),
      row('2028-03-01', 9999), row('2027-02-28', 9999), row('bad', 99), row('2027-05-01', 0.1),
    ], today)).toEqual({ currency: 'EUR', asOfDate: today, startDate: '2027-03-01', endDate: '2028-02-29',
      monthCount: 12, validTransactionCount: 2, invalidInRangeCount: 1, undatedCount: 1,
      grossLosses: '1500.00', wins: '300.00', monthlyBaseline: '100.00', status: 'Available' });
  });

  it.each([
    [[], 'NoHistory', null], [[row('bad', 100)], 'Unavailable', null],
    [[row('2028-02-12', 100, 'Win')], 'Available', '0.00'],
    [[row('2028-02-12', 6)], 'Available', '0.01'],
    [[...Array.from({ length: 12 }, () => row('2028-02-12', 10_000_000)), row('2028-02-12', 5)], 'Available', '100000.00'],
    [[...Array.from({ length: 12 }, () => row('2028-02-12', 10_000_000)), row('2028-02-12', 6)], 'AboveLimit', null],
  ] as const)('handles baseline state %# after rounding', (rows, status, monthlyBaseline) => {
    expect(demoWhatIfBaseline(rows, today)).toMatchObject({ status, monthlyBaseline });
  });
});
