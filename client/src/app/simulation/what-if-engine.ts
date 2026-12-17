import { formatCents, roundRatio } from '../demo/demo-money';
import { isSupportedCalendarDate } from '../utils/calendar-date';
import type { WhatIfGoalInput, WhatIfGoalProjection, WhatIfInput, WhatIfResult } from './what-if.models';

const calendarMinimum = '2000-01-01';
const calendarMaximum = '2100-12-31';

export function calculateWhatIf(input: WhatIfInput): WhatIfResult {
  const baseline = parseHundredths(input.monthlyBaseline, 10_000_000n, 'monthlyBaseline');
  const reduction = parseHundredths(input.reductionPercent, 10_000n, 'reductionPercent');
  const horizon = input.horizonMonths === undefined ? 12 : input.horizonMonths;
  if (!Number.isInteger(horizon) || horizon < 1 || horizon > 120) {
    throw new RangeError('horizonMonths must be an integer from 1 to 120.');
  }
  validateDate(input.asOfDate, 'asOfDate');

  const monthly = roundRatio(baseline * reduction, 10_000n, 'away');
  const total = monthly * BigInt(horizon);
  const goal = input.goal === undefined ? null : estimateGoal(input.goal, monthly, total, horizon, input.asOfDate);

  return {
    monthlySavings: formatCents(monthly),
    annualEquivalent: formatCents(monthly * 12n),
    projectedSavings: formatCents(total),
    points: Array.from({ length: horizon + 1 }, (_, month) => ({
      month, projectedSavings: formatCents(monthly * BigInt(month)),
    })),
    goal,
  };
}

function estimateGoal(goal: WhatIfGoalInput, monthly: bigint, total: bigint, horizon: number,
                      asOfDate: string): WhatIfGoalProjection {
  if (!goal || typeof goal !== 'object') {
    throw new RangeError('goal must specify a remaining amount and an optional target date.');
  }
  const remaining = parseHundredths(goal.remainingAmount, 100_000_000n, 'remainingAmount');
  if (goal.targetDate !== null) {
    validateDate(goal.targetDate, 'targetDate');
  }

  // At least one cent per month bounds any finite estimate to 100,000,000 months.
  const months = remaining === 0n ? 0 : monthly === 0n ? null : Number((remaining + monthly - 1n) / monthly);
  const reachable = months !== null && months <= horizon;
  const completionDate = reachable && months > 0 ? anchoredMonth(asOfDate, months) : null;

  return {
    monthsToGoal: months,
    completionDate,
    reachableWithinHorizon: reachable,
    shortfall: formatCents(remaining > total ? remaining - total : 0n),
    exceedsTargetDate: completionDate !== null && goal.targetDate !== null ? completionDate > goal.targetDate : null,
  };
}

function parseHundredths(value: string, maximum: bigint, name: string): bigint {
  if (typeof value !== 'string' || value.length > maximum.toString().length + 1 ||
      !/^(?:0|[1-9][0-9]*)\.[0-9]{2}(?![\s\S])/.test(value)) {
    throw new RangeError(`${name} must use a canonical nonnegative value with two decimal places.`);
  }
  const parsed = BigInt(value.replace('.', ''));
  if (parsed > maximum) {
    throw new RangeError(`${name} exceeds the supported maximum.`);
  }
  return parsed;
}

function validateDate(value: string, name: string): void {
  if (typeof value !== 'string' || value < calendarMinimum || value > calendarMaximum ||
      !isSupportedCalendarDate(value)) {
    throw new RangeError(`${name} must be a supported calendar date.`);
  }
}

function anchoredMonth(anchor: string, months: number): string {
  const [year, month, day] = anchor.split('-').map(Number);
  const monthIndex = month - 1 + months;
  const endYear = year + Math.floor(monthIndex / 12);
  const endMonth = monthIndex % 12 + 1;
  const leap = endYear % 4 === 0 && (endYear % 100 !== 0 || endYear % 400 === 0);
  const monthLength = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][endMonth - 1];
  return `${endYear}-${String(endMonth).padStart(2, '0')}-${String(Math.min(day, monthLength)).padStart(2, '0')}`;
}
