import { anchoredMonth } from '../utils/calendar-date';
import type { DemoGoalData } from './demo-goal-model';

const min = '2000-01-01';
const max = '2100-12-31';
const clip = (day: string) => day < min ? min : day > max ? max : day;
const seedId = (prefix: number, index: number) => prefix + '0000000-0000-4000-8000-00000000000' + index;

export function seedDemoGoals(anchor: string): DemoGoalData {
  const origin = clip(anchor);
  const offset = (days: number) => clip(new Date(Date.parse(origin) + days * 86_400_000).toISOString().slice(0, 10));
  const createdAtUtc = offset(-60) + 'T12:00:00.000Z';
  const clock = { createdAtUtc, updatedAtUtc: null };
  return {
    goals: ([
      ['Emergency fund', 'EmergencyFund', 30_000, 6],
      ['Travel', 'Travel', 60_000, 9],
      ['Technology', 'Technology', 15_000, 0],
    ] as const).map(([name, category, targetCents, months], index) => ({
      ...clock, id: seedId(1, index + 1), requestId: seedId(3, index + 1), name, description: null, category,
      targetCents, targetDate: months ? clip(anchoredMonth(origin, months)) : null, version: '1',
    })),
    goalContributions: [[2500, -30], [5000, -7], [8000, -42], [12000, -14], [5000, -40], [10000, -3]]
      .map(([amountCents, days], index) => {
        const contributionDate = offset(days);
        return {
          id: seedId(2, index + 1), requestId: seedId(4, index + 1), goalId: seedId(1, Math.floor(index / 2) + 1),
          amountCents, contributionDate, createdAtUtc: contributionDate + 'T12:00:00.000Z', updatedAtUtc: null, note: null,
        };
      }),
  };
}
