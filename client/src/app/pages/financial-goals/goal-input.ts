import { goalText } from '../../utils/goal-text';
import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import { anchoredMonth, formatCalendarDate, isSupportedCalendarDate } from '../../utils/calendar-date';
import { GOAL_CATEGORIES, GoalCategory } from '../../services/financial-goals.models';

export const GOAL_MIN_DATE = '2000-01-01';
export const GOAL_MAX_DATE = '2100-12-31';
export const GOAL_MAX_CENTS = 100_000_000n;
export const CONTRIBUTION_MAX_CENTS = 10_000_000n;

export function textLimit(max: number, required = false): ValidatorFn {
  return ({ value }: AbstractControl): ValidationErrors | null => {
    const text = goalText(value);
    if (!text && required) return { required: true };
    if (/[\u0000\uD800-\uDFFF]/u.test(text)) return { invalidText: true };
    return [...text].length > max ? { textLimit: true } : null;
  };
}

export function canonicalAmount(raw: string, maximumCents: bigint): string | null {
  const match = /^([0-9]{1,12})(?:\.([0-9]{1,2}))?$/.exec(raw.trim());
  if (!match) return null;
  const whole = BigInt(match[1]);
  const fraction = (match[2] ?? '').padEnd(2, '0');
  const cents = whole * 100n + BigInt(fraction);
  return cents >= 1n && cents <= maximumCents ? whole.toString() + '.' + fraction : null;
}

export function amountLimit(max: bigint): ValidatorFn {
  return ({ value }: AbstractControl) => canonicalAmount(value, max) ? null : { invalidAmount: true };
}

export function goalDate(value: string): boolean {
  return value >= GOAL_MIN_DATE && value <= GOAL_MAX_DATE && isSupportedCalendarDate(value);
}

export function dateLimit(required = false, today?: () => string): ValidatorFn {
  return ({ value }: AbstractControl) => {
    if (!value) return required ? { required: true } : null;
    if (!goalDate(value)) return { invalidDate: true };
    return today && value > today() ? { futureDate: true } : null;
  };
}

export function categoryLabel(category: GoalCategory): string {
  return category === 'EmergencyFund' ? 'Emergency fund' : category;
}

export const goalCategory: ValidatorFn = ({ value }) => GOAL_CATEGORIES.includes(value) ? null : { invalidCategory: true };

export function goalCalendar(now = new Date(), detected = Intl.DateTimeFormat().resolvedOptions().timeZone) {
  let timeZone = 'UTC';
  try {
    if (detected && /^[A-Za-z0-9_+./-]{1,100}$/.test(detected) && !/^[+-]/.test(detected)) {
      timeZone = new Intl.DateTimeFormat('en', { timeZone: detected }).resolvedOptions().timeZone;
    }
  } catch {
    // Match the server's fallback when the browser supplies no supported calendar zone.
  }
  const parts = new Intl.DateTimeFormat('en', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(now);
  const component = (type: string) => parts.find(part => part.type === type)?.value;
  return { timeZone, today: [component('year'), component('month'), component('day')].join('-') };
}

export function calendarDelay(now: Date, utc: boolean): number {
  const next = new Date(now);
  if (utc) next.setUTCHours(24, 0, 0, 0);
  else next.setHours(24, 0, 0, 0);
  return Math.max(100, next.getTime() - now.getTime() + 50);
}

export function shortDeadline(asOf: string, target: string): boolean {
  if (target < asOf) return false;
  return target < anchoredMonth(asOf, 1);
}

export { formatCalendarDate, goalText };
