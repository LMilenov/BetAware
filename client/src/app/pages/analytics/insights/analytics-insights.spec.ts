import type { AnalyticsResponse, AnalyticsSummary } from '../../../services/analytics';
import { generateAnalyticsInsights } from './analytics-insights';

const summary: AnalyticsSummary = {
  totalWins: '10.00', totalLosses: '100.00', netResult: '-90.00',
  transactionCount: 4, winCount: 1, lossCount: 3,
  averageMonthlyNetLoss: '90.00', fullMonthsUsedForAverage: 1, largestIndividualLoss: '40.00',
};

function data(current: Partial<AnalyticsSummary> = {}, previous: Partial<AnalyticsSummary> = {},
              comparison: Partial<AnalyticsResponse['comparison']> = {}): AnalyticsResponse {
  return {
    currency: 'EUR', period: { startDate: '2026-01-01', endDate: '2026-01-31' },
    summary: { ...summary, ...current }, monthly: [], yearly: [],
    comparison: {
      mode: 'previousCalendarMonths', period: { startDate: '2025-12-01', endDate: '2025-12-31' },
      summary: { ...summary, ...previous }, netResultDelta: '0.00', winsDelta: '0.00',
      lossesDelta: '0.00', winsChangePercent: null, lossesChangePercent: '0.00', ...comparison,
    },
    dataQuality: { undatedTransactionCountAllTime: 0, excludedInvalidRecordCount: 0, comparisonExcludedInvalidRecordCount: 0 },
  };
}

describe('Smart Insights rules', () => {
  it.each([
    ['-70.00', '-90.00', '20.00', 'Recorded net loss', 'net loss was lower'],
    ['-100.00', '-90.00', '-10.00', 'Recorded net loss', 'net loss was higher'],
    ['-90.00', '-90.00', '0.00', 'Recorded net loss', 'net result was unchanged'],
    ['25.00', '15.00', '10.00', 'Recorded net gain', 'net gain was higher'],
    ['15.00', '25.00', '-10.00', 'Recorded net gain', 'net gain was lower'],
    ['0.00', '0.00', '0.00', 'Recorded neutral net result', 'net result was unchanged'],
    ['25.00', '-25.00', '50.00', 'Recorded net gain', 'from a net loss to a net gain'],
    ['-25.00', '25.00', '-50.00', 'Recorded net loss', 'from a net gain to a net loss'],
    ['0.00', '-1.00', '1.00', 'Recorded neutral net result', 'to a neutral net result'],
  ])('reports %s from %s with API delta %s', (net, previous, delta, title, phrase) => {
    const insight = generateAnalyticsInsights(data({ netResult: net }, { netResult: previous },
      { netResultDelta: delta })).primary[0];
    expect(insight.title).toBe(title);
    expect(insight.message).toContain(phrase);
    expect(insight.message).not.toContain('%');
    if (delta !== '0.00') expect(insight.amount?.value).toBe(delta);
  });

  it.each([
    ['90.00', '100.00', '-10.00', '-10.00', 'lower', '10.00% lower'],
    ['110.00', '100.00', '10.00', '10.00', 'higher', '10.00% higher'],
    ['100.00', '100.00', '0.00', '0.00', 'unchanged', 'were unchanged'],
    ['1.00', '0.00', '1.00', null, 'higher', 'percentage change is unavailable'],
    ['0.00', '0.00', '0.00', null, 'unchanged', 'no recorded losses'],
    ['100.01', '100.00', '0.01', null, 'higher', 'were higher'],
  ])('compares total losses %s and %s without inventing a percentage', (current, previous, delta, percent, direction, phrase) => {
    const result = generateAnalyticsInsights(data({ totalLosses: current }, { totalLosses: previous },
      { lossesDelta: delta, lossesChangePercent: percent }));
    const insight = result.primary.find(item => item.id === 'losses');
    expect(insight?.message).toContain(direction);
    expect(insight?.message).toContain(phrase);
    expect(insight?.amount?.value).toBe(delta);
    if (percent === null) expect(insight?.message).not.toMatch(/%|infinity/i);
  });

  it('distinguishes no recorded transactions from a recorded result of exactly zero', () => {
    const empty = generateAnalyticsInsights(data({ transactionCount: 0, netResult: '0.00' }));
    expect(empty.primary).toEqual([]);
    expect(empty.notices.map(n => n.id)).toEqual(['selected-empty']);
    const zero = generateAnalyticsInsights(data({ netResult: '0.00' }, { transactionCount: 0 }));
    expect(zero.primary[0].message).toBe('Recorded wins and losses balance in the selected period.');
    expect(zero.primary[0].amount?.value).toBe('0.00');
    expect(zero.primary.some(item => item.id === 'losses')).toBe(false);
    expect(zero.notices.map(n => n.id)).toEqual(['previous-empty']);
    expect(zero.comparisonMode).toBeNull();
  });

  it('limits primary insights and suppresses redundant or unavailable monthly and largest-loss context', () => {
    const average = generateAnalyticsInsights(data({ averageMonthlyNetLoss: '0.00', fullMonthsUsedForAverage: 2 }));
    expect(average.primary.map(item => item.id)).toEqual(['net', 'losses', 'average']);
    expect(average.primary[2].message).toContain('including any complete months with no recorded transactions');
    expect(average.primary[2].amount?.value).toBe('0.00');

    const largest = generateAnalyticsInsights(data({ largestIndividualLoss: '50.00', lossCount: 2 }));
    expect(largest.primary.map(item => item.id)).toEqual(['net', 'losses', 'largest']);
    expect(largest.primary[2].amount?.value).toBe('50.00');

    const noLoss = generateAnalyticsInsights(data({ lossCount: 0, largestIndividualLoss: null, averageMonthlyNetLoss: null }));
    expect(noLoss.primary.map(item => item.id)).toEqual(['net', 'losses']);
    const onlyLosses = generateAnalyticsInsights(data({ winCount: 0 }, { winCount: 0 }, { lossesDelta: '1.00' }));
    expect(onlyLosses.primary.some(item => item.id === 'losses')).toBe(false);
  });

  it('preserves partial coverage and empty-month notices outside the primary limit', () => {
    const report = data({}, {}, { mode: 'previousEqualDays' });
    report.monthly = [{
      ...report.period, year: 2026, month: 1, isPartial: true,
      totals: { ...report.summary, transactionCount: 0 },
    }];
    const result = generateAnalyticsInsights(report);
    expect(result.primary).toHaveLength(3);
    expect(result.notices.map(n => n.id)).toEqual(['calendar', 'empty-months']);
    expect(result.comparisonMode).toBe('previousEqualDays');
    expect(result.notices[0].message).toContain('partial calendar months.');
    report.monthly = [];
    report.yearly = [{ ...report.period, year: 2026, isPartial: true, totals: report.summary }];
    const yearly = generateAnalyticsInsights(report).notices;
    expect(yearly.map(n => n.id)).toEqual(['calendar']);
    expect(yearly[0].message).toContain('partial calendar years.');
  });

  it.each(['excludedInvalidRecordCount', 'comparisonExcludedInvalidRecordCount', 'undatedTransactionCountAllTime'] as const)(
    'withholds relative claims for %s',
    category => {
      const report = data({}, {}, { netResultDelta: '20.00', lossesDelta: '-10.00' });
      report.dataQuality[category] = 1;
      const result = generateAnalyticsInsights(report);
      expect(result.notices.map(n => n.id)).toContain('historical');
      expect(result.comparisonMode).toBeNull();
      if (category === 'excludedInvalidRecordCount') expect(result.primary).toEqual([]);
      else {
        expect(result.primary.map(i => i.id)).toEqual(['net', 'average']);
        expect(result.primary[0].amount?.label).toBe('Selected period');
      }
    },
  );

  it('uses exact comparisons above the JavaScript safe integer range and preserves cent differences', () => {
    const high = '9007199254740993.13';
    const low = '9007199254740993.12';
    const result = generateAnalyticsInsights(data(
      { totalLosses: low, netResult: '-' + low, largestIndividualLoss: '4503599627370496.56' },
      { totalLosses: high, netResult: '-' + high },
      { netResultDelta: '0.01', lossesDelta: '-0.01', lossesChangePercent: '0.00' },
    ));
    expect(result.primary[0].message).toContain('net loss was lower');
    expect(result.primary[0].amount?.value).toBe('0.01');
    expect(result.primary[1].message).toContain('losses were lower');
    expect(result.primary[1].amount?.value).toBe('-0.01');
    expect(result.primary[1].message).not.toContain('0.00%');
    expect(result.primary[2].amount?.value).toBe('4503599627370496.56');
  });

  it('does not make claims about actual activity, behaviour changes or future outcomes', () => {
    const report = data({ netResult: '5.00' }, { netResult: '-5.00' }, { netResultDelta: '10.00' });
    const text = JSON.stringify(generateAnalyticsInsights(report));
    expect(text).not.toMatch(/no gambling|improve|worsen|guarantee|success|predict|strategy/i);
  });
});
