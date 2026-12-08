import type { AnalyticsPeriod } from '../../services/analytics';
import { isSupportedCalendarDate, localCalendarDate } from '../../utils/calendar-date';

export type AnalyticsPreset = 3 | 6 | 12 | 24;

export function browserCalendar(now = new Date()): { today: string; timeZone: string } {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return timeZone
    ? { today: localCalendarDate(now), timeZone }
    : { today: now.toISOString().slice(0, 10), timeZone: 'UTC' };
}

export function presetPeriod(months: AnalyticsPreset, today: string): AnalyticsPeriod {
  const [year, month] = today.split('-').map(Number);
  const firstMonth = year * 12 + month - months;
  const startYear = String(Math.floor(firstMonth / 12)).padStart(4, '0');
  const startMonth = String(firstMonth % 12 + 1).padStart(2, '0');
  return { startDate: `${startYear}-${startMonth}-01`, endDate: today };
}

export function rangeError({ startDate, endDate }: AnalyticsPeriod, today: string): string {
  if (!isSupportedCalendarDate(startDate) || !isSupportedCalendarDate(endDate)) {
    return 'Enter a valid start date and end date.';
  }
  if (endDate < startDate) return 'End date must be on or after start date.';
  if (endDate > today) return 'End date cannot be in the future.';

  const [startYear, startMonth, startDay] = startDate.split('-').map(Number);
  const [endYear, endMonth, endDay] = endDate.split('-').map(Number);
  const startMonthIndex = (startYear - 1) * 12 + startMonth - 1;
  const months = (endYear - startYear) * 12 + endMonth - startMonth + 1;
  if (months > 60) return 'Select at most 60 calendar months.';

  // Mirror the API's earliest comparison date. UTC is used only for calendar arithmetic.
  const nextMonth = new Date(0);
  nextMonth.setUTCFullYear(endYear, endMonth, 0);
  const wholeMonths = startDay === 1 && endDay === nextMonth.getUTCDate();
  const firstSupported = Date.parse('0001-01-02T00:00:00Z');
  const start = Date.parse(startDate);
  const comparisonStart = start - (Date.parse(endDate) - start + 86_400_000);
  if (wholeMonths ? startMonthIndex <= months : comparisonStart < firstSupported) {
    return 'Start date is too early to calculate a comparison period.';
  }
  return '';
}
