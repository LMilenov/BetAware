import { rangeError } from '../pages/analytics/analytics-dates';
import type { AnalyticsPeriod, AnalyticsResponse } from '../services/analytics';
import { DAY_MS, dayOffset, firstDay, groups, monthIndex, totals } from './demo-financial';
import { type DemoTransaction, dayInZone } from './demo-model';
import { formatCents, roundRatio } from './demo-money';

type Totals = ReturnType<typeof totals>;

const money = (cents: number) => formatCents(BigInt(cents));

function present({ wins, losses, net, count, winCount, lossCount }: Totals) {
  return { totalWins: money(wins), totalLosses: money(losses), netResult: money(net),
    transactionCount: count, winCount, lossCount };
}

function collect(records: readonly DemoTransaction[], { startDate, endDate }: AnalyticsPeriod) {
  const selected = records.filter(record => record.day >= startDate && record.day <= endDate);
  const first = monthIndex(startDate);
  const months = groups(selected, record => monthIndex(record.day));
  const monthly = Array.from({ length: monthIndex(endDate) - first + 1 }, (_, offset) => {
    const index = first + offset;
    const monthStart = firstDay(index);
    const monthEnd = dayOffset(firstDay(index + 1), -1);
    const start = monthStart < startDate ? startDate : monthStart;
    const end = monthEnd > endDate ? endDate : monthEnd;
    return {
      year: Math.floor(index / 12), month: index % 12 + 1, startDate: start, endDate: end,
      isPartial: start !== monthStart || end !== monthEnd, records: months.get(index) ?? [],
    };
  });
  const full = monthly.filter(month => !month.isPartial);
  const fullTotals = totals(full.flatMap(month => month.records));
  const total = totals(selected);
  return {
    monthly, selected, total,
    summary: {
      ...present(total), largestIndividualLoss: total.lossCount ? money(total.biggestLoss) : null,
      averageMonthlyNetLoss: fullTotals.count
        ? formatCents(roundRatio(BigInt(Math.max(0, -fullTotals.net)), BigInt(full.length), 'away')) : null,
      fullMonthsUsedForAverage: full.length,
    },
  };
}

export function demoAnalytics(
  records: readonly DemoTransaction[], period: AnalyticsPeriod, timeZone: string, now = new Date(),
): AnalyticsResponse {
  const today = dayInZone(now, timeZone);
  if (!today) throw new RangeError('Enter a supported IANA time zone.');
  const invalid = rangeError(period, today);
  if (invalid) throw new RangeError(invalid);

  const first = monthIndex(period.startDate);
  const last = monthIndex(period.endDate);
  const whole = period.startDate.endsWith('-01') && period.endDate === dayOffset(firstDay(last + 1), -1);
  const elapsed = (Date.parse(period.endDate) - Date.parse(period.startDate)) / DAY_MS + 1;
  const previousPeriod = {
    startDate: whole ? firstDay(first - (last - first + 1)) : dayOffset(period.startDate, -elapsed),
    endDate: dayOffset(period.startDate, -1),
  };
  const current = collect(records, period);
  const previous = collect(records, previousPeriod);
  const years = groups(current.selected, record => Number(record.day.slice(0, 4)));
  const firstYear = Number(period.startDate.slice(0, 4));
  const lastYear = Number(period.endDate.slice(0, 4));
  const change = (value: number, before: number) => before > 0 && current.total.count && previous.total.count
    ? formatCents(roundRatio(BigInt(value - before) * 10_000n, BigInt(before), 'away')) : null;

  return {
    currency: 'EUR', period, summary: current.summary,
    monthly: current.monthly.map(({ records: entries, ...month }) => ({ ...month, totals: present(totals(entries)) })),
    yearly: Array.from({ length: lastYear - firstYear + 1 }, (_, offset) => {
      const year = firstYear + offset;
      const startDate = year === firstYear ? period.startDate : firstDay(year * 12);
      const endDate = year === lastYear ? period.endDate : dayOffset(firstDay((year + 1) * 12), -1);
      return { year, startDate, endDate, isPartial: !startDate.endsWith('-01-01') || !endDate.endsWith('-12-31'),
        totals: present(totals(years.get(year) ?? [])) };
    }),
    comparison: {
      mode: whole ? 'previousCalendarMonths' : 'previousEqualDays', period: previousPeriod,
      summary: previous.summary, winsDelta: money(current.total.wins - previous.total.wins),
      lossesDelta: money(current.total.losses - previous.total.losses),
      netResultDelta: money(current.total.net - previous.total.net),
      winsChangePercent: change(current.total.wins, previous.total.wins),
      lossesChangePercent: change(current.total.losses, previous.total.losses),
    },
    dataQuality: { undatedTransactionCountAllTime: 0, excludedInvalidRecordCount: 0,
      comparisonExcludedInvalidRecordCount: 0 },
  };
}
