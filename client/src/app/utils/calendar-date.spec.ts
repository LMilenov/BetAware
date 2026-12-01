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
