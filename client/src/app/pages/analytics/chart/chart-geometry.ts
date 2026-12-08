import type { AnalyticsMonth, AnalyticsYear } from '../../../services/analytics';

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const left = 74;
const top = 14;
const bottom = 178;
const slot = 72;

export type ChartPeriod = AnalyticsMonth | AnalyticsYear;
export type ChartMode = 'grouped' | 'net';

export function periodName(period: ChartPeriod): string {
  return 'month' in period ? `${months[period.month - 1]} ${period.year}` : String(period.year);
}

function cents(value: string): bigint | null {
  // Decimal money from the API has two digits after the decimal point.
  return /^-?\d{1,29}\.\d{2}$/.test(value) ? BigInt(value.replace('.', '')) : null;
}

function niceStep(minimum: bigint): bigint {
  const scale = 10n ** BigInt(minimum.toString().length - 1);
  return ([1n, 2n, 5n, 10n].find(interval => interval * scale >= minimum) ?? 10n) * scale;
}

function axisText(value: bigint): string {
  const magnitude = value < 0n ? -value : value;
  const sign = value < 0n ? '−' : '';
  const integer = (magnitude / 100n).toString();
  if (integer.length > 6) {
    // The chosen steps are exact powers of ten or small multiples of them.
    const digits = integer.replace(/0+$/, '');
    const mantissa = digits.length > 1 ? digits[0] + '.' + digits.slice(1) : digits;
    return `${sign}${mantissa}e${integer.length - 1}`;
  }
  const fraction = magnitude % 100n;
  return sign + integer + (fraction ? '.' + fraction.toString().padStart(2, '0') : '');
}

export function chartGeometry(periods: readonly ChartPeriod[], mode: ChartMode) {
  const trend = mode === 'net';
  const values = periods.map(period => ({
    period,
    amounts: [cents(period.totals.totalWins), cents(period.totals.totalLosses)],
    net: cents(period.totals.netResult),
  }));

  let maximum = 0n;
  for (const item of values) {
    for (const value of trend ? [item.net] : item.amounts) {
      if (value !== null && (value > maximum || -value > maximum)) {
        maximum = value < 0n ? -value : value;
      }
    }
  }

  const intervals = trend ? 2n : 4n;
  const step = niceStep(maximum === 0n ? 100n : (maximum + intervals - 1n) / intervals);
  const upper = intervals * step;
  const lower = trend ? -upper : 0n;
  const y = (value: bigint) => top + Number((upper - value) * 1_000_000n / (upper - lower)) / 1_000_000 * (bottom - top);
  const zero = y(0n);
  const ticks = Array.from({ length: 5 }, (_, i) => {
    const value = upper - BigInt(i) * step;
    return { label: axisText(value), y: y(value), isZero: value === 0n };
  });

  // One fixed-width slot per period keeps all labels readable in a contained scrolling viewport.
  const plotWidth = Math.max(244, periods.length * slot);
  const points = values.map(({ period, amounts, net }, index) => {
    const x = left + plotWidth / 2 + (index - (periods.length - 1) / 2) * slot;
    const validBars = amounts.every(value => value !== null && value >= 0n);
    const recorded = period.totals.transactionCount > 0;
    return {
      label: periodName(period), period, x, recorded,
      netY: recorded && net !== null ? y(net) : null,
      heights: recorded && validBars ? amounts.map(value => Math.max(0, zero - y(value!))) : null,
    };
  });

  const segments = [];
  for (let index = 1; index < points.length; index++) {
    const from = points[index - 1];
    const to = points[index];
    if (from.netY !== null && to.netY !== null) {
      segments.push({ x1: from.x, y1: from.netY, x2: to.x, y2: to.netY });
    }
  }
  return { width: left + plotWidth + 18, right: left + plotWidth, zero, ticks, points, segments };
}
