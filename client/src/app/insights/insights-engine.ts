import { formatCents, roundRatio } from '../demo/demo-money';
import { calculateWhatIf } from '../simulation/what-if-engine';
import type { WhatIfHistoricalBaselineDto } from '../simulation/what-if.models';
import { anchoredMonth } from '../utils/calendar-date';

export interface ActivityMonth {
  month: string;
  grossLosses: string;
  wins: string;
  weekendLosses: string;
  transactions: number;
  losses: number;
  days: number;
  lossDays: number;
  excluded: number;
}
export interface ContributionMonth { month: string; amount: string; goals: number }
export interface InsightGoal {
  id: string;
  name: string;
  targetAmount: string;
  savedAmount: string;
  remainingAmount: string;
  progressPercent: string;
  status: string;
}
export interface InsightsData {
  currency: 'EUR';
  asOfDate: string;
  latestRecordedDay: string | null;
  currentMonthExcluded: number;
  activity: ActivityMonth[];
  contributions: ContributionMonth[];
  featuredGoal: InsightGoal | null;
  completedGoals: number;
  baseline: WhatIfHistoricalBaselineDto;
}

export type Category = 'Trends' | 'Activity' | 'Goals';
export interface Insight {
  id: string;
  category: Category;
  title: string;
  value: string;
  explanation: string;
  start: string;
  end: string;
  tone: 'neutral' | 'positive' | 'attention';
  goalId?: string;
  action?: 'goals' | 'what-if';
}
export const DAY = 86_400_000;
export const cents = (money: string) => BigInt(money.replace('.', ''));
const eur = (amount: bigint) => formatCents(amount, true) + ' EUR';
const percent = (part: bigint, whole: bigint) => formatCents(roundRatio(part * 10000n, whole, 'away')) + '%';
const net = (row: ActivityMonth) => {
  const difference = cents(row.grossLosses) - cents(row.wins);
  return difference > 0n ? difference : 0n;
};
const usable = (row: ActivityMonth | undefined): row is ActivityMonth => !!row?.transactions && !row.excluded;
export const monthAt = (day: string, offset: number) => anchoredMonth(day.slice(0, 7) + '-01', offset).slice(0, 7);
const endOf = (month: string) => new Date(Date.parse(anchoredMonth(month + '-01', 1)) - DAY).toISOString().slice(0, 10);

export function insightReport(data: InsightsData, month = monthAt(data.asOfDate, -1)) {
  const start = month + '-01', end = endOf(month);
  const former = monthAt(start, -1);
  const rows = new Map(data.activity.map(row => [row.month, row]));
  const current = rows.get(month), previous = rows.get(former), older = rows.get(monthAt(start, -2));
  const result: Insight[] = [];
  const add = (category: Category, id: string, title: string, value: string, explanation: string,
    options: Partial<Pick<Insight, 'start' | 'end' | 'tone' | 'goalId' | 'action'>> = {}) =>
    result.push({ category, id, title, value, explanation, start, end, tone: 'neutral', ...options });

  const recorded = current?.transactions ?? 0;
  const amount = current ? net(current) : 0n;
  const contribution = data.contributions.find(row => row.month === month);
  let change: string | null = null;
  if (usable(current) && usable(previous)) {
    const prior = net(previous);
    const delta = amount - prior;
    if (delta !== 0n) {
      const down = delta < 0n;
      const magnitude = down ? -delta : delta;
      const displayChange = prior > 0n ? percent(magnitude, prior) : eur(magnitude);
      change = (down ? 'decreased by ' : 'increased by ') + displayChange;
      add('Trends', 'monthly-change', down ? 'Lower recorded net loss' : 'Higher recorded net loss', displayChange,
        `Recorded net loss moved from ${eur(prior)} to ${eur(amount)} across two completed months.`,
        { start: former + '-01', tone: down ? 'positive' : 'attention' });
    }
    if (usable(older)) {
      const oldest = net(older);
      const rising = oldest < prior && prior < amount;
      const falling = oldest > prior && prior > amount;
      if (rising || falling) add('Trends', 'three-month-trend',
        rising ? 'Recorded net loss rose across three months' : 'Recorded net loss fell across three months',
        eur(amount), `Completed months recorded ${eur(oldest)}, ${eur(prior)}, and ${eur(amount)} in order.`,
        { start: older.month + '-01', tone: falling ? 'positive' : 'attention' });
    }
  }
  if (usable(current)) {
    add('Trends', 'losses-and-wins', 'Recorded losses and wins', eur(amount),
      `Gross recorded losses were ${eur(cents(current.grossLosses))}. Recorded wins were ${eur(cents(current.wins))}. The value shown is recorded net loss, floored at zero.`);
    if (current.losses >= 3 && current.lossDays >= 3 && cents(current.grossLosses) > 0n)
      add('Activity', 'weekend-share', 'Weekend share of recorded gross losses',
        percent(cents(current.weekendLosses), cents(current.grossLosses)),
        `${eur(cents(current.weekendLosses))} of ${eur(cents(current.grossLosses))} was recorded on Saturdays and Sundays.`);
    if (current.transactions >= 3 && current.days >= 2)
      add('Activity', 'recorded-frequency', 'Days with recorded transactions', String(current.days),
        `${current.transactions} transactions were recorded across ${current.days} calendar days in this month.`);
  }

  const latest = data.latestRecordedDay;
  if (latest) {
    const elapsed = (Date.parse(data.asOfDate) - Date.parse(latest)) / DAY;
    const reliableGap = latest.slice(0, 7) >= monthAt(data.asOfDate, -25) && !data.baseline.undatedCount && !data.currentMonthExcluded &&
      !data.activity.some(row => row.month >= latest.slice(0, 7) && row.excluded);
    const gap = elapsed >= 14 && reliableGap;
    add('Activity', 'latest-record', gap ? 'Period without recorded transactions' : 'Latest valid recording',
      elapsed === 0 ? 'Today' : `${elapsed} ${elapsed === 1 ? 'day' : 'days'}`,
      gap ? `No transactions have been recorded in the ${elapsed} days since the latest valid recording. This describes records only.`
        : 'Calendar time since the latest valid recorded transaction.', { start: latest, end: data.asOfDate });
  }

  const baseline = data.baseline;
  if (baseline.status === 'Available' && baseline.monthlyBaseline !== null && !baseline.undatedCount &&
      !baseline.invalidInRangeCount) {
    const reference = { start: baseline.startDate, end: baseline.endDate };
    add('Trends', 'monthly-average', 'Historical average monthly net loss', eur(cents(baseline.monthlyBaseline)),
      'The baseline pools the last 12 completed calendar months, including months without records, and floors net loss at zero.',
      reference);
    if (cents(baseline.monthlyBaseline) > 0n) {
      const simulation = calculateWhatIf({ monthlyBaseline: baseline.monthlyBaseline, reductionPercent: '25.00',
        asOfDate: data.asOfDate, horizonMonths: 1 });
      if (cents(simulation.monthlySavings) > 0n)
        add('Goals', 'hypothetical-reduction', 'Hypothetical monthly savings', eur(cents(simulation.monthlySavings)),
          'A hypothetical reduction of 25% of the historical baseline. This estimate is separate from recorded contributions.',
          { ...reference, action: 'what-if' });
    }
  }

  if (contribution) add('Goals', 'monthly-contributions', 'Recorded savings contributions', eur(cents(contribution.amount)),
    `Active contributions dated in this month across ${contribution.goals} ${contribution.goals === 1 ? 'goal' : 'goals'}.`,
    { action: 'goals' });
  const goal = data.featuredGoal;
  if (goal) {
    add('Goals', 'goal-progress', 'Current progress toward a goal', goal.progressPercent + '%',
      `${goal.name} · ${goal.status}. ${eur(cents(goal.savedAmount))} recorded toward ${eur(cents(goal.targetAmount))}.`,
      { start: data.asOfDate, end: data.asOfDate, goalId: goal.id });
    if (usable(current) && amount > 0n && cents(goal.targetAmount) > 0n)
      add('Goals', 'goal-comparison', 'Recorded net loss compared with a goal', percent(amount, cents(goal.targetAmount)),
        `${eur(amount)} in recorded net loss equals this share of the ${eur(cents(goal.targetAmount))} target for ${goal.name}. This is a comparison only.`,
        { goalId: goal.id });
  }
  if (data.completedGoals > 0) add('Goals', 'current-completed', 'Currently completed goals', String(data.completedGoals),
    'This is the current count, independent of the selected month.', { start: data.asOfDate, end: data.asOfDate, action: 'goals' });

  return { insights: result, recorded, change, end, partial: !!current?.excluded || !!baseline.undatedCount,
    hasHistory: !!latest, net: recorded ? eur(amount) : null,
    gross: recorded && current ? eur(cents(current.grossLosses)) : null, wins: recorded && current ? eur(cents(current.wins)) : null,
    contribution: contribution ? eur(cents(contribution.amount)) : null, contributingGoals: contribution?.goals ?? 0 };
}

export function dashboardInsights(insights: readonly Insight[]): Insight[] {
  const priorities = ['monthly-change', 'three-month-trend', 'weekend-share', 'latest-record', 'monthly-contributions',
    'goal-progress', 'hypothetical-reduction', 'monthly-average', 'losses-and-wins', 'recorded-frequency', 'current-completed'];
  const chosen: Insight[] = [];
  for (const id of priorities) {
    const insight = insights.find(item => item.id === id);
    if (insight && !chosen.some(item => item.category === insight.category || item.id === id)) chosen.push(insight);
    if (chosen.length === 3) break;
  }
  return chosen;
}
