import { describe, expect, it } from 'vitest';
import { DEMO_CATEGORIES } from './demo-model';
import { generateDemoTransactions } from './demo-seed';

describe('Demo synthetic dataset', () => {
  it('matches the approved total, yearly and monthly control values', () => {
    const rows = generateDemoTransactions('2026-12-11');
    const summary = (year?: string) => {
      const selected = rows.filter(row => !year || row.day.startsWith(year));
      const wins = selected.filter(row => row.type === 'Win').reduce((total, row) => total + row.amountCents, 0);
      const losses = selected.filter(row => row.type === 'Loss').reduce((total, row) => total + row.amountCents, 0);
      return { count: selected.length, wins, losses, net: wins - losses };
    };
    expect(summary()).toEqual({ count: 53, wins: 95600, losses: 191150, net: -95550 });
    expect(summary('2025')).toEqual({ count: 27, wins: 48300, losses: 102300, net: -54000 });
    expect(summary('2026')).toEqual({ count: 26, wins: 47300, losses: 88850, net: -41550 });
    expect(new Set(rows.map(row => row.day.slice(0, 7))).size).toBe(18);
    expect(Math.max(...rows.filter(row => row.type === 'Loss').map(row => row.amountCents))).toBe(15025);
    expect(new Set(rows.map(row => row.category))).toEqual(new Set(DEMO_CATEGORIES));
    expect(rows.every(row => row.note === 'Fictional demo transaction.')).toBe(true);
  });

  it('generates the same records, IDs and historical slots for the same anchor', () => {
    const rows = generateDemoTransactions('2026-12-11');
    expect(rows).toEqual(generateDemoTransactions('2026-12-11'));
    expect(new Set(rows.map(row => row.id)).size).toBe(53);
    expect(rows.slice(0, 4).map(row => [row.id, row.day])).toEqual([
      [1, '2025-01-04'], [2, '2025-01-09'], [3, '2025-01-14'], [4, '2025-01-21'],
    ]);
    expect(rows.slice(-2).map(row => [row.id, row.day])).toEqual([[231, '2026-12-03'], [232, '2026-12-09']]);
  });

  it.each([
    ['2027-01-01', '2025-02-04', '2027-01-01', '2027-01-01'],
    ['2026-12-31', '2025-01-04', '2026-12-03', '2026-12-09'],
    ['2028-02-29', '2026-03-04', '2028-02-03', '2028-02-09'],
  ])('anchors a full 24-month interval at %s without future rows', (anchor, first, currentFirst, currentLast) => {
    const rows = generateDemoTransactions(anchor);
    expect(rows[0].day).toBe(first);
    expect(rows.slice(-2).map(row => row.day)).toEqual([currentFirst, currentLast]);
    expect(rows.every(row => row.day <= anchor)).toBe(true);
  });
});
