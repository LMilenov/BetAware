import { FormControl } from '@angular/forms';
import { describe, expect, it } from 'vitest';
import { calendarDelay, canonicalAmount, CONTRIBUTION_MAX_CENTS, dateLimit, goalCalendar, goalDate, goalText,
  GOAL_MAX_CENTS, shortDeadline, textLimit } from './goal-input';

describe('Financial Goals validation and calendar', () => {
  it.each([['0', null], ['-1.00', null], ['1.001', null], ['1e2', null], ['1,200', null], ['1.', null],
    [' 00010.1 ', '10.10'], ['1000000', '1000000.00'], ['1000000.01', null], ['0.01', '0.01']])(
    'canonicalizes %s without rounding', (value, expected) => expect(canonicalAmount(value, GOAL_MAX_CENTS)).toBe(expected));
  it('uses the contribution limit independently', () => {
    expect(canonicalAmount('100000.00', CONTRIBUTION_MAX_CENTS)).toBe('100000.00');
    expect(canonicalAmount('100000.01', CONTRIBUTION_MAX_CENTS)).toBeNull();
  });
  it('counts valid Unicode scalars and matches server whitespace handling', () => {
    expect(goalText('\u0085\u2000Goal\u3000')).toBe('Goal');
    expect(goalText('\uFEFFGoal')).toBe('\uFEFFGoal');
    expect(textLimit(80, true)(new FormControl('💡'.repeat(80)))).toBeNull();
    expect(textLimit(80)(new FormControl('💡'.repeat(81)))).toEqual({ textLimit: true });
    expect(textLimit(80, true)(new FormControl('   '))).toEqual({ required: true });
    expect(textLimit(80)(new FormControl('\0'))).toEqual({ invalidText: true });
    expect(textLimit(80)(new FormControl('\uD800'))).toEqual({ invalidText: true });
  });
  it.each([
    ['UTC', '2028-03-01T01:30:00Z', '2028-03-01'],
    ['Europe/Sofia', '2028-02-29T22:30:00Z', '2028-03-01'],
    ['America/New_York', '2028-03-01T01:30:00Z', '2028-02-29'],
    ['Asia/Tokyo', '2028-02-29T16:30:00Z', '2028-03-01'],
    ['America/New_York', '2026-03-08T07:00:00Z', '2026-03-08'],
    ['America/New_York', '2026-11-01T06:30:00Z', '2026-11-01'],
    ['Europe/Sofia', '2026-03-29T01:00:00Z', '2026-03-29'],
    ['+00:00', '2028-02-29T23:59:59Z', '2028-02-29'],
  ])('uses the applicable calendar day in %s at %s', (zone, instant, day) => {
    expect(goalCalendar(new Date(instant), zone).today).toBe(day);
  });
  it('validates date limits, same-day and leap day without interpreting a date as a local instant', () => {
    expect(goalDate('2028-02-29')).toBe(true);
    expect(goalDate('2027-02-29')).toBe(false);
    expect(goalDate('2101-01-01')).toBe(false);
    const contribution = dateLimit(true, () => '2028-02-29');
    expect(contribution(new FormControl('2028-02-29'))).toBeNull();
    expect(contribution(new FormControl('2028-03-01'))).toEqual({ futureDate: true });
    expect(dateLimit()(new FormControl(''))).toBeNull();
  });
  it('anchors short deadlines to the original day at the end of the month', () => {
    expect(shortDeadline('2028-01-31', '2028-02-28')).toBe(true);
    expect(shortDeadline('2028-01-31', '2028-02-29')).toBe(false);
    expect(shortDeadline('2028-01-31', '2028-01-31')).toBe(true);
    expect(shortDeadline('2028-01-31', '2028-01-30')).toBe(false);
    expect(calendarDelay(new Date('2028-02-29T23:59:59.900Z'), true)).toBe(150);
  });
});
