import { DEMO_CATEGORIES, DemoTransaction } from './demo-model';

const templates = [
  [['Win', 3000], ['Win', 2000], ['Loss', 8525], ['Loss', 3525]],
  [['Win', 9075], ['Loss', 4025]],
  [],
  [['Win', 2025], ['Loss', 15025], ['Loss', 3000]],
] as const;
const current = [['Win', 1025], ['Loss', 4575]] as const;
const historicDays = [4, 9, 14, 21];
const currentDays = [3, 9];

export function generateDemoTransactions(anchor: string): readonly DemoTransaction[] {
  const [year, month, day] = anchor.split('-').map(Number);
  const records: DemoTransaction[] = [];
  for (let monthIndex = 0; monthIndex < 24; monthIndex++) {
    const isCurrent = monthIndex === 23;
    const template = isCurrent ? current : templates[monthIndex % templates.length];
    const absoluteMonth = year * 12 + month - 1 - (23 - monthIndex);
    const monthKey = `${String(Math.floor(absoluteMonth / 12)).padStart(4, '0')}-${String(absoluteMonth % 12 + 1).padStart(2, '0')}`;

    for (let slot = 0; slot < template.length; slot++) {
      const [type, amountCents] = template[slot];
      const dayNumber = isCurrent ? Math.min(currentDays[slot], day) : historicDays[slot];
      const transactionDay = `${monthKey}-${String(dayNumber).padStart(2, '0')}`;
      records.push({
        id: monthIndex * 10 + slot + 1, amountCents, type,
        category: DEMO_CATEGORIES[(monthIndex + slot) % DEMO_CATEGORIES.length],
        day: transactionDay, note: 'Fictional demo transaction.', timeZone: 'UTC',
        createdAt: `${transactionDay}T12:00:00.000Z`, updatedAt: null,
      });
    }
  }
  return records;
}
