import type { AnalyticsComparison, AnalyticsResponse, AnalyticsSummary } from '../../../services/analytics';

interface Insight {
  id: 'net' | 'losses' | 'average' | 'largest';
  title: string;
  message: string;
  amount?: { label: string; value: string };
}

interface InsightNotice {
  id: 'selected-empty' | 'previous-empty' | 'historical' | 'calendar' | 'empty-months';
  kind: 'coverage' | 'data-quality';
  message: string;
}

export interface AnalyticsInsights {
  primary: readonly Insight[];
  notices: readonly InsightNotice[];
  comparisonMode: AnalyticsComparison['mode'] | null;
}

const maximumPrimaryInsights = 3;

function cents(value: string | null): bigint | null {
  return value !== null && /^-?\d{1,29}\.\d{2}$/.test(value) ? BigInt(value.replace('.', '')) : null;
}

function absolute(value: string): string {
  return value.replace(/^-/, '');
}

function netLabel(cents: bigint): string {
  return cents < 0n ? 'net loss' : cents > 0n ? 'net gain' : 'neutral net result';
}

function netInsight(summary: AnalyticsSummary, comparison: AnalyticsComparison | null): Insight | null {
  const net = cents(summary.netResult);
  if (net === null) return null;

  const label = netLabel(net);
  const title = 'Recorded ' + label;
  const previous = comparison ? cents(comparison.summary.netResult) : null;
  const delta = comparison ? cents(comparison.netResultDelta) : null;
  if (!comparison || previous === null || delta === null) {
    return {
      id: 'net', title, message: net === 0n
        ? 'Recorded wins and losses balance in the selected period.'
        : 'Recorded wins and losses produced this result in the selected period.',
      amount: { label: 'Selected period', value: absolute(summary.netResult) },
    };
  }

  if (delta === 0n) {
    return {
      id: 'net', title, message: 'The recorded net result was unchanged from the previous period.',
      amount: { label: 'Selected period', value: absolute(summary.netResult) },
    };
  }

  const before = netLabel(previous);
  let message: string;
  if (before !== label) {
    message = `The recorded result went from a ${before} to a ${label}.`;
  } else {
    const lower = net < 0n ? delta > 0n : delta < 0n;
    message = `Recorded ${label} was ${lower ? 'lower' : 'higher'} than in the previous period.`;
  }
  return {
    id: 'net', title, message,
    amount: { label: 'Change in net result', value: comparison.netResultDelta },
  };
}

function lossesInsight(summary: AnalyticsSummary, comparison: AnalyticsComparison): Insight | null {
  const current = cents(summary.totalLosses);
  const previous = cents(comparison.summary.totalLosses);
  const delta = cents(comparison.lossesDelta);
  if (current === null || previous === null || delta === null) return null;
  // With losses only in both periods, the net comparison already communicates this change.
  if (summary.winCount === 0 && comparison.summary.winCount === 0 && delta !== 0n) return null;

  const direction = current < previous ? 'lower' : current > previous ? 'higher' : 'unchanged';
  const percentage = comparison.lossesChangePercent;
  const validPercentage = cents(percentage);
  let message = direction === 'unchanged'
    ? 'Recorded total losses were unchanged from the previous period.'
    : `Recorded total losses were ${direction} than in the previous period.`;
  if (previous === 0n) {
    message += ' The previous period had no recorded losses, so a percentage change is unavailable.';
  } else if (percentage !== null && validPercentage !== null && validPercentage !== 0n && direction !== 'unchanged') {
    message += ` The recorded change was ${absolute(percentage)}% ${direction}.`;
  }
  return { id: 'losses', title: 'Recorded total losses', message,
    amount: { label: 'Change in losses', value: comparison.lossesDelta } };
}

function contextInsight(summary: AnalyticsSummary): Insight | null {
  const average = cents(summary.averageMonthlyNetLoss);
  const months = summary.fullMonthsUsedForAverage;
  const largest = cents(summary.largestIndividualLoss);
  const total = cents(summary.totalLosses);
  // A largest-loss note is useful when it describes the concentration across multiple losses.
  if (summary.lossCount > 1 && summary.largestIndividualLoss !== null && largest !== null &&
      largest > 0n && total !== null && largest * 2n >= total) {
    return {
      id: 'largest', title: 'Largest recorded loss',
      message: `One transaction accounted for at least half of the total amount across ${summary.lossCount} recorded losses in the selected period.`,
      amount: { label: 'Single recorded loss', value: summary.largestIndividualLoss },
    };
  }
  if (summary.averageMonthlyNetLoss !== null && average !== null && months > 0) {
    return {
      id: 'average', title: 'Monthly average coverage',
      message: `The average uses ${months} complete calendar ${months === 1 ? 'month' : 'months'}, including any complete months with no recorded transactions.`,
      amount: { label: 'Average monthly net loss', value: summary.averageMonthlyNetLoss },
    };
  }
  return null;
}

export function generateAnalyticsInsights(report: AnalyticsResponse): AnalyticsInsights {
  const { summary, comparison, dataQuality } = report;
  const hasSelected = summary.transactionCount > 0;
  const hasPrevious = comparison.summary.transactionCount > 0;
  const selectedAffected = dataQuality.excludedInvalidRecordCount > 0;
  const historical = selectedAffected || dataQuality.comparisonExcludedInvalidRecordCount > 0 ||
    dataQuality.undatedTransactionCountAllTime > 0;
  const comparable = hasSelected && hasPrevious && !historical;
  const notices: InsightNotice[] = [];
  if (historical) {
    notices.push({ id: 'historical', kind: 'data-quality',
      message: selectedAffected
        ? 'Some selected-period records were excluded. Financial insights are unavailable for this period. See Data quality for the counts.'
        : 'Comparisons are unavailable here because historical records were excluded or could not be assigned to a date. See Data quality for the counts.' });
  }
  if (!hasSelected) notices.push({ id: 'selected-empty', kind: 'coverage',
    message: 'No recorded transactions are available for the selected period.' });
  if (!hasPrevious && hasSelected) notices.push({ id: 'previous-empty', kind: 'coverage',
    message: 'No recorded transactions are available for the previous period.' });
  const partialMonths = report.monthly.some(month => month.isPartial);
  const partialYears = report.yearly.some(year => year.isPartial);
  if (partialMonths || partialYears) {
    const coverage = partialMonths && partialYears ? 'months and years' : partialMonths ? 'months' : 'years';
    notices.push({ id: 'calendar', kind: 'coverage',
      message: `This selection includes partial calendar ${coverage}. Only dates within the selected range are included.` });
  }
  if (hasSelected && report.monthly.some(month => month.totals.transactionCount === 0)) {
    notices.push({ id: 'empty-months', kind: 'coverage',
      message: 'Some selected months have no recorded transactions.' });
  }

  const primary = hasSelected && !selectedAffected ? [
    netInsight(summary, comparable ? comparison : null),
    comparable ? lossesInsight(summary, comparison) : null,
    contextInsight(summary),
  ].filter((insight): insight is Insight => insight !== null).slice(0, maximumPrimaryInsights) : [];

  return { primary, notices, comparisonMode: comparable ? comparison.mode : null };
}
