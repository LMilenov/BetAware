import { browserCalendar, presetPeriod, rangeError } from '../pages/analytics/analytics-dates';
import { formatCalendarDate, isSupportedCalendarDate, localCalendarDate } from './calendar-date';

describe('Calendar dates', () => {
  it.each([
    ['2026-01-01', new Date(2026, 0, 1, 0, 15)],
    ['2025-12-31', new Date(2025, 11, 31, 23, 45)],
    ['2026-03-08', new Date(2026, 2, 8, 1, 59)],
    ['2026-03-08', new Date(2026, 2, 8, 3, 0)],
    ['2026-03-29', new Date(2026, 2, 29, 2, 59)],
    ['2026-03-29', new Date(2026, 2, 29, 4, 0)],
    ['2026-10-25', new Date(2026, 9, 25, 3, 0)],
    ['2026-11-01', new Date(2026, 10, 1, 1, 30)]
  ])('keeps %s around local midnight or a daylight saving transition', (day, time) => {
    expect(localCalendarDate(time)).toBe(day);
  });

  it('validates leap years and formats calendar strings without using the local clock', () => {
    expect(isSupportedCalendarDate('2024-02-29')).toBe(true);
    for (const invalid of ['', '2025-02-29', '2026-04-31', '2026-01-01T12:00:00Z', '0001-01-01', '9999-12-31']) {
      expect(isSupportedCalendarDate(invalid)).toBe(false);
    }
    expect(formatCalendarDate('2024-02-29')).toBe('29 Feb 2024');
    expect(formatCalendarDate(null)).toBe('Date unavailable');
  });
});

// Analytics calendar coverage runs in the existing CI timezone matrix.
describe('Analytics calendar periods', () => {
  it.each([
    [3, '2025-12-01'], [6, '2025-09-01'], [12, '2025-03-01'], [24, '2024-03-01'],
  ] as const)('starts %i affected months at the correct calendar boundary', (months, startDate) => {
    const { today, timeZone } = browserCalendar(new Date(2026, 1, 15, 0, 5));
    expect(timeZone).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
    expect(presetPeriod(months, today)).toEqual({ startDate, endDate: '2026-02-15' });
  });

  it.each([
    ['2024-02-29', '2024-02-29', ''],
    ['2025-02-29', '2025-03-01', 'Enter a valid start date and end date.'],
    ['2021-03-01', '2026-02-15', ''],
    ['2021-02-28', '2026-02-15', 'Select at most 60 calendar months.'],
    ['2026-02-15', '2026-02-16', 'End date cannot be in the future.'],
    ['0001-01-02', '0001-01-02', 'Start date is too early to calculate a comparison period.'],
    ['0001-01-03', '0001-01-03', ''],
    ['0001-02-01', '0001-02-28', 'Start date is too early to calculate a comparison period.'],
    ['0001-03-01', '0001-03-31', ''],
  ])('validates %s to %s independently of the runtime timezone', (startDate, endDate, expected) => {
    expect(rangeError({ startDate, endDate }, '2026-02-15')).toBe(expected);
  });
});
