import { describe, expect, it } from 'vitest';
import { type ActivityMonth, type InsightsData, dashboardInsights, insightReport } from './insights-engine';

const row = (month: string, grossLosses: string, wins = '0.00', extra: Partial<ActivityMonth> = {}): ActivityMonth =>
  ({ month, grossLosses, wins, weekendLosses: '120.00', transactions: 4, losses: 3, days: 4, lossDays: 3, excluded: 0, ...extra });
const fixture = (): InsightsData => ({
  asOfDate: '2028-03-16', latestRecordedDay: '2028-02-29', currency: 'EUR', currentMonthExcluded: 0,
  activity: [row('2028-02', '240.00', '100.00'), row('2028-01', '200.00'), row('2027-12', '270.00')],
  contributions: [{ month: '2028-02', amount: '30.01', goals: 1 }],
  featuredGoal: { id: 'goal', name: 'Emergency', targetAmount: '300.00', savedAmount: '30.01',
    remainingAmount: '269.99', progressPercent: '10.00', status: 'Active' },
  completedGoals: 1,
  baseline: { currency: 'EUR', asOfDate: '2028-03-16', startDate: '2027-03-01', endDate: '2028-02-29',
    monthCount: 12, validTransactionCount: 12, invalidInRangeCount: 0, undatedCount: 0,
    grossLosses: '710.00', wins: '100.00', monthlyBaseline: '50.83', status: 'Available' },
});

describe('Smart Insights exact completed-month rules', () => {
  it('matches an independent leap-month fixture', () => {
    const report = insightReport(fixture());
    expect(report).toMatchObject({ net: '140.00 EUR', gross: '240.00 EUR', wins: '100.00 EUR',
      end: '2028-02-29', recorded: 4, contribution: '30.01 EUR', contributingGoals: 1 });
    const values = Object.fromEntries(report.insights.map(item => [item.id, item.value]));
    expect(values).toMatchObject({ 'monthly-change': '30.00%', 'three-month-trend': '140.00 EUR',
      'weekend-share': '50.00%', 'recorded-frequency': '4', 'latest-record': '16 days',
      'goal-comparison': '46.67%', 'hypothetical-reduction': '12.71 EUR', 'monthly-average': '50.83 EUR' });
  });

  it('uses the January predecessor and an absolute change from zero', () => {
    const data = fixture();
    data.activity = [row('2028-01', '0.01'), row('2027-12', '12.00', '12.00')];
    expect(insightReport(data, '2028-01').insights.find(x => x.id === 'monthly-change'))
      .toMatchObject({ value: '0.01 EUR', tone: 'attention', start: '2027-12-01', end: '2028-01-31' });
  });

  it('does not equate missing or invalid observations with zero', () => {
    const data = fixture();
    data.activity = [row('2028-02', '240.00', '100.00', { excluded: 1 })];
    data.baseline = { ...data.baseline, invalidInRangeCount: 1 };
    const report = insightReport(data);
    expect(report.partial).toBe(true);
    expect(report.insights.map(x => x.id)).not.toEqual(expect.arrayContaining(['weekend-share', 'monthly-change']));
    expect(report.insights.some(x => x.id === 'hypothetical-reduction')).toBe(false);
    expect(insightReport(data, '2028-01').net).toBeNull();
  });

  it.each([{ losses: 2 }, { lossDays: 2 }, { grossLosses: '0.00' }])
    ('suppresses weekend claims below an evidence threshold %j', extra => {
      const data = fixture();
      data.activity = [row('2028-02', '240.00', '100.00', extra)];
      expect(insightReport(data).insights.some(x => x.id === 'weekend-share')).toBe(false);
    });

  it('picks diverse, unique cards in a deterministic order', () => {
    const input = fixture();
    const first = insightReport(input).insights;
    expect(insightReport(input).insights).toEqual(first);
    expect(dashboardInsights([...first, first[0]]).map(x => x.id))
      .toEqual(['monthly-change', 'weekend-share', 'monthly-contributions']);
  });
});
