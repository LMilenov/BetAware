import { monthAt, type ActivityMonth, type InsightsData } from '../insights/insights-engine';
import { isSupportedCalendarDate } from '../utils/calendar-date';
import { demoGoalOperations } from './demo-goals';
import { dayInZone, type DemoSnapshot } from './demo-model';
import { formatCents } from './demo-money';
import { demoWhatIfBaseline } from './demo-what-if-baseline';

function activityBucket() {
  return { gross: 0n, wins: 0n, weekend: 0n, count: 0, losses: 0, excluded: 0,
    days: new Set<string>(), lossDays: new Set<string>() };
}

export function demoInsights(snapshot: DemoSnapshot, zone: string, now = new Date()): InsightsData {
  const today = dayInZone(now, zone);
  if (!today) throw new RangeError('Enter a supported time zone.');
  const current = today.slice(0, 7);
  const first = monthAt(today, -25);
  const months = new Map<string, ReturnType<typeof activityBucket>>();
  let latestRecordedDay: string | null = null;
  let currentMonthExcluded = 0;
  for (const { day, type, amountCents } of snapshot.transactions) {
    if (!isSupportedCalendarDate(day) || day > today) continue;
    const valid = Number.isInteger(amountCents) && amountCents >= 1 && amountCents <= 10_000_000 &&
      (type === 'Loss' || type === 'Win');
    if (valid && (latestRecordedDay === null || day > latestRecordedDay)) latestRecordedDay = day;
    const key = day.slice(0, 7);
    if (key === current && !valid) currentMonthExcluded++;
    if (key < first || key >= current) continue;
    const row = months.get(key) ?? activityBucket();
    months.set(key, row);
    if (!valid) { row.excluded++; continue; }
    row.count++;
    row.days.add(day);
    if (type === 'Win') row.wins += BigInt(amountCents);
    else {
      row.gross += BigInt(amountCents);
      row.losses++;
      row.lossDays.add(day);
      const weekday = new Date(day + 'T00:00:00Z').getUTCDay();
      if (weekday === 0 || weekday === 6) row.weekend += BigInt(amountCents);
    }
  }
  const activity: ActivityMonth[] = [...months].sort(([a], [b]) => b.localeCompare(a)).map(([month, row]) => ({
    month, grossLosses: formatCents(row.gross), wins: formatCents(row.wins), weekendLosses: formatCents(row.weekend),
    transactions: row.count, losses: row.losses, days: row.days.size, lossDays: row.lossDays.size, excluded: row.excluded,
  }));
  const contributions = new Map<string, { cents: bigint; ids: Set<string> }>();
  const goals = new Set(snapshot.goals.map(goal => goal.id));
  for (const entry of snapshot.goalContributions) {
    if (!('contributionDate' in entry) || !goals.has(entry.goalId)) continue;
    const month = entry.contributionDate.slice(0, 7);
    if (month < first || month >= current) continue;
    const row = contributions.get(month) ?? { cents: 0n, ids: new Set<string>() };
    row.cents += BigInt(entry.amountCents);
    row.ids.add(entry.goalId);
    contributions.set(month, row);
  }
  const summary = demoGoalOperations(snapshot, () => { throw new Error('Insights are read-only.'); }, zone, now).summary();
  const goal = summary.featuredGoal;
  return { currency: 'EUR', asOfDate: today, latestRecordedDay, currentMonthExcluded, activity,
    contributions: [...contributions].sort(([a], [b]) => b.localeCompare(a)).map(([month, row]) => ({
      month, amount: formatCents(row.cents), goals: row.ids.size,
    })),
    featuredGoal: goal && { id: goal.id, name: goal.name, targetAmount: goal.targetAmount, savedAmount: goal.savedAmount,
      remainingAmount: goal.remainingAmount, progressPercent: goal.progressPercent, status: goal.status },
    completedGoals: summary.completedCount, baseline: demoWhatIfBaseline(snapshot.transactions, today),
  };
}
