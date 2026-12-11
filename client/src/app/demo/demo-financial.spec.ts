import { describe, expect, it } from 'vitest';
import { demoAnalytics } from './demo-analytics';
import { demoAlternatives, demoDashboard, demoInvestments } from './demo-financial';
import { compound, formatCents, roundRatio } from './demo-money';
import { generateDemoTransactions } from './demo-seed';

const records = generateDemoTransactions('2026-12-11');
const now = new Date('2026-12-11T12:00:00Z');

describe('demo financial projections', () => {
  it('uses the same filtered UTC dates for every Dashboard metric and allocation', () => {
    const report = demoDashboard(records, 1, '2026-10-01', '2026-12-11');
    expect(report).toMatchObject({ totalTransactions: 4, netResult: 15, totalLost: 86, winRate: 50 });
    expect(report.monthlyStatistics.map(item => item.netResult)).toEqual([50.5, 0, -35.5]);
    expect(report.categoryStatistics.reduce((sum, item) => sum + item.totalLost, 0)).toBe(report.totalLost);
    expect(report.investmentPotential.every(item => item.totalLosses === report.totalLost)).toBe(true);
    expect(() => demoDashboard(records, 1, '2024-12-31', '2026-12-01')).toThrow(RangeError);
  });

  it('preserves exact Analytics amounts, distinct empty months and the full-month denominator', () => {
    const report = demoAnalytics(records, { startDate: '2025-01-01', endDate: '2026-12-11' }, 'UTC', now);
    expect(report.summary).toEqual({ transactionCount: 53, winCount: 24, lossCount: 29,
      totalWins: '956.00', totalLosses: '1911.50', netResult: '-955.50', largestIndividualLoss: '150.25',
      averageMonthlyNetLoss: '40.00', fullMonthsUsedForAverage: 23 });
    expect(report.monthly.filter(month => !month.totals.transactionCount)).toHaveLength(6);
    expect(report.yearly.map(year => year.totals.netResult)).toEqual(['-540.00', '-415.50']);
    expect(report.yearly.map(year => year.isPartial)).toEqual([false, true]);
  });

  it('compares full calendar months and preserves null percentage when a period has no records', () => {
    const october = demoAnalytics(records, { startDate: '2026-10-01', endDate: '2026-10-31' }, 'UTC', now);
    expect(october.comparison).toMatchObject({
      mode: 'previousCalendarMonths', summary: { netResult: '-70.50' },
      netResultDelta: '121.00', winsChangePercent: '81.50', lossesChangePercent: '-66.60',
    });
    const november = demoAnalytics(records, { startDate: '2026-11-01', endDate: '2026-11-30' }, 'UTC', now);
    expect(november.summary.averageMonthlyNetLoss).toBeNull();
    expect(november.comparison.lossesChangePercent).toBeNull();
  });

  it('uses equal days for partial ranges with timezone-aware today around midnight', () => {
    const period = { startDate: '2026-12-11', endDate: '2026-12-11' };
    const clock = new Date('2026-12-10T23:30:00Z');
    expect(demoAnalytics(records, period, 'Asia/Tokyo', clock).comparison).toMatchObject({
      mode: 'previousEqualDays', period: { startDate: '2026-12-10', endDate: '2026-12-10' },
    });
    expect(() => demoAnalytics(records, period, 'America/New_York', clock)).toThrow(RangeError);
  });

  it('returns all versioned catalog entries, exact remainders and a true zero budget', () => {
    const alternatives = demoAlternatives(records);
    expect(alternatives.items.map(item => item.id)).toEqual(Array.from({ length: 24 }, (_, i) => i + 1));
    expect(alternatives.items[0]).toMatchObject({ currency: 'EUR', price: 35, quantity: 54,
      remainingAmount: 21.5, presentation: { remainingAmount: '21.50' } });
    expect(demoAlternatives([]).items.every(item => item.quantity === 0)).toBe(true);

    const investments = demoInvestments(records);
    expect(investments.horizons).toEqual([1, 5, 10, 25, 50]);
    expect(investments.scenarios).toHaveLength(8);
    expect(investments.scenarios.find(scenario => scenario.name === 'Global ETF')?.projections[0])
      .toMatchObject({ possibleUnits: 76, investedAmount: 1900, uninvestedAmount: 11.5,
        estimatedValue: 2014, presentation: { estimatedValue: '2,014.00' } });
  });

  it('separates halfway-to-even ratios from final cent rounding away from zero', () => {
    expect(roundRatio(125n, 10n, 'even')).toBe(12n);
    expect(roundRatio(135n, 10n, 'even')).toBe(14n);
    expect(roundRatio(-125n, 10n, 'away')).toBe(-13n);
    expect(compound(2500, 600, 1).displayedValue).toBe(2650n);
    expect(compound(5100, 150, 1).displayedValue).toBe(5177n);
    expect(formatCents(-1_234_567n, true)).toBe('-12,345.67');
  });
});
