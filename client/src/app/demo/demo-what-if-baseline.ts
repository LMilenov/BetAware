import type { WhatIfHistoricalBaselineDto } from '../simulation/what-if.models';
import { isSupportedCalendarDate } from '../utils/calendar-date';
import { anchoredMonth } from '../utils/calendar-date';
import type { DemoTransaction } from './demo-model';
import { formatCents, roundRatio } from './demo-money';

export function demoWhatIfBaseline(records: readonly DemoTransaction[], asOfDate: string): WhatIfHistoricalBaselineDto {
  const end = asOfDate.slice(0, 8) + '01';
  const startDate = anchoredMonth(end, -12);
  const endDate = new Date(Date.parse(end) - 86_400_000).toISOString().slice(0, 10);
  let losses = 0n, wins = 0n, validTransactionCount = 0, invalidInRangeCount = 0, undatedCount = 0;
  for (const { day, type, amountCents } of records) {
    if (!isSupportedCalendarDate(day)) { undatedCount++; continue; }
    if (day < startDate || day >= end) continue;
    if (!Number.isInteger(amountCents) || amountCents < 1 || amountCents > 10_000_000 ||
        (type !== 'Win' && type !== 'Loss')) { invalidInRangeCount++; continue; }
    validTransactionCount++;
    if (type === 'Loss') losses += BigInt(amountCents);
    else wins += BigInt(amountCents);
  }
  const monthly = roundRatio(losses > wins ? losses - wins : 0n, 12n, 'away');
  const status = !validTransactionCount
    ? invalidInRangeCount || undatedCount ? 'Unavailable' : 'NoHistory'
    : monthly > 10_000_000n ? 'AboveLimit' : 'Available';
  return { currency: 'EUR', asOfDate, startDate, endDate, monthCount: 12, validTransactionCount,
    invalidInRangeCount, undatedCount, status,
    grossLosses: validTransactionCount ? formatCents(losses) : null,
    wins: validTransactionCount ? formatCents(wins) : null,
    monthlyBaseline: status === 'Available' ? formatCents(monthly) : null,
  };
}
