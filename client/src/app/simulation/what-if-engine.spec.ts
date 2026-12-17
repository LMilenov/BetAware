import { describe, expect, it } from 'vitest';
import { calculateWhatIf } from './what-if-engine';
import type { WhatIfInput } from './what-if.models';

const start: WhatIfInput = { monthlyBaseline: '100.00', reductionPercent: '25.00', asOfDate: '2028-01-31' };
function goal(remainingAmount: string, targetDate: string | null = null) {
  return { remainingAmount, targetDate };
}

describe('What If engine', () => {
  it('uses the default year and rounds goal months up', () => {
    const result = calculateWhatIf({ ...start, goal: goal('260.01', '2028-11-30') });
    expect(result).toMatchObject({ monthlySavings: '25.00', annualEquivalent: '300.00', projectedSavings: '300.00',
      goal: { monthsToGoal: 11, completionDate: '2028-12-31', reachableWithinHorizon: true,
        shortfall: '0.00', exceedsTargetDate: true },
    });
    expect(result.points).toHaveLength(13);
    expect(result.points[0]).toEqual({ month: 0, projectedSavings: '0.00' });
    expect(result.points[7]).toEqual({ month: 7, projectedSavings: '175.00' });
  });

  it('rounds a half cent once and carries the rounded monthly result into annual and cumulative values', () => {
    const result = calculateWhatIf({
      ...start, monthlyBaseline: '10.05', reductionPercent: '50.00', horizonMonths: 6, goal: goal('31.00'),
    });
    expect(result).toMatchObject({ monthlySavings: '5.03', annualEquivalent: '60.36', projectedSavings: '30.18',
      goal: { monthsToGoal: 7, completionDate: null, reachableWithinHorizon: false,
        shortfall: '0.82', exceedsTargetDate: null },
    });
    expect(result.points.map(point => point.projectedSavings))
      .toEqual(['0.00', '5.03', '10.06', '15.09', '20.12', '25.15', '30.18']);
  });

  it.each([
    ['50.00', '0.01', '0.12', '0.03', 2, '0.00'],
    ['49.99', '0.00', '0.00', '0.00', null, '0.02'],
  ] as const)('handles the one-cent threshold at %s percent', (rate, monthly, annual, total, months, shortfall) => {
    expect(calculateWhatIf({ ...start, monthlyBaseline: '0.01', reductionPercent: rate, horizonMonths: 3,
      goal: goal('0.02') })).toMatchObject({
      monthlySavings: monthly, annualEquivalent: annual, projectedSavings: total,
      goal: { monthsToGoal: months, shortfall, reachableWithinHorizon: months !== null },
    });
  });

  it('supports the exact maximum and month 120 with no rounding drift', () => {
    const result = calculateWhatIf({ ...start, monthlyBaseline: '100000.00', reductionPercent: '100.00',
      horizonMonths: 120, asOfDate: '2099-12-31', goal: goal('1000000.00') });
    expect(result).toMatchObject({ monthlySavings: '100000.00', annualEquivalent: '1200000.00',
      projectedSavings: '12000000.00', goal: { monthsToGoal: 10, completionDate: '2100-10-31' } });
    expect(result.points).toHaveLength(121);
    expect(result.points[120]).toEqual({ month: 120, projectedSavings: '12000000.00' });
  });

  it.each([
    ['2028-01-31', '100.00', '2028-02-29'],
    ['2028-01-31', '200.00', '2028-03-31'],
    ['2027-01-31', '100.00', '2027-02-28'],
    ['2027-01-31', '200.00', '2027-03-31'],
    ['2099-12-31', '100.00', '2100-01-31'],
    ['2100-01-31', '100.00', '2100-02-28'],
    ['2100-12-31', '1000000.00', '2110-12-31'],
  ])('anchors %s independently for a remaining amount of %s', (asOfDate, remaining, completionDate) => {
    const monthlyBaseline = remaining === '1000000.00' ? '8333.34' : '100.00';
    const result = calculateWhatIf({ ...start, monthlyBaseline, reductionPercent: '100.00',
      horizonMonths: 120, asOfDate, goal: goal(remaining, '2100-12-31') });
    expect(result.goal?.completionDate).toBe(completionDate);
  });

  it('marks completion on the exact target date as on time', () => {
    expect(calculateWhatIf({ ...start, horizonMonths: 1, goal: goal('25.00', '2028-02-29') }).goal)
      .toEqual({ monthsToGoal: 1, completionDate: '2028-02-29', reachableWithinHorizon: true,
        shortfall: '0.00', exceedsTargetDate: false });
  });

  it('preserves completed goals and distinguishes valid zero inputs from invalid values', () => {
    const zero = calculateWhatIf({ ...start, monthlyBaseline: '0.00', goal: goal('0.00') });
    expect(zero.monthlySavings).toBe('0.00');
    expect(zero.goal).toEqual({ monthsToGoal: 0, completionDate: null, reachableWithinHorizon: true,
      shortfall: '0.00', exceedsTargetDate: null });
    expect(calculateWhatIf({ ...start, reductionPercent: '0.00', goal: goal('25.00') }).goal)
      .toEqual({ monthsToGoal: null, completionDate: null, reachableWithinHorizon: false,
        shortfall: '25.00', exceedsTargetDate: null });
    expect(calculateWhatIf({ ...start, monthlyBaseline: '0.01', reductionPercent: '100.00', goal: goal('1000000.00') }).goal)
      .toMatchObject({ monthsToGoal: 100000000, completionDate: null, shortfall: '999999.88' });
  });

  it.each(['', '01.00', ' 1.00', '1.00\n', '1', '1.1', '1.001', '1,00', '-1.00', '+1.00', '1e2',
    '100000.01', '9'.repeat(10000), NaN, Infinity, null])('rejects invalid baseline %#', monthlyBaseline => {
    expect(() => calculateWhatIf({ ...start, monthlyBaseline: monthlyBaseline as string })).toThrow(RangeError);
  });

  it.each(['', '0.001', '100.01', '-0.01', '01.00', '%10.00'])('rejects invalid reduction %s', reductionPercent => {
    expect(() => calculateWhatIf({ ...start, reductionPercent })).toThrow(RangeError);
  });

  it.each([0, 121, -1, 1.5, NaN, Infinity, null, '12'])('rejects invalid horizon %s', horizonMonths => {
    expect(() => calculateWhatIf({ ...start, horizonMonths: horizonMonths as number })).toThrow(RangeError);
  });

  it.each(['1999-12-31', '2101-01-01', '2100-02-29', '2028-02-30', '2028-1-31', '2028-01-31T00:00:00Z'])
    ('rejects invalid calendar input %s for anchor and target', date => {
      expect(() => calculateWhatIf({ ...start, asOfDate: date })).toThrow(RangeError);
      expect(() => calculateWhatIf({ ...start, goal: goal('1.00', date) })).toThrow(RangeError);
    });

  it.each(['1000000.01', '-0.01', '1.001', 'NaN'])('rejects invalid remaining amount %s', amount => {
    expect(() => calculateWhatIf({ ...start, goal: goal(amount) })).toThrow(RangeError);
  });
});
