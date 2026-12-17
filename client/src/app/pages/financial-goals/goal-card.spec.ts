import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { FinancialGoalDto } from '../../services/financial-goals.models';
import { GoalCard } from './goal-card';

const goal: FinancialGoalDto = {
  id: 'one', name: 'Car', category: 'EmergencyFund', description: null, targetAmount: '1000000.00',
  targetDate: null, currency: 'EUR', savedAmount: '0.00', remainingAmount: '1000000.00',
  progressPercent: '0.00', requiredMonthlySavings: null, daysRemaining: null,
  status: 'Active', asOfDate: '2028-01-31', createdAtUtc: '2028-01-30T00:00:00Z', updatedAtUtc: null,
  version: '9007199254740993',
};

describe('GoalCard', () => {
  it.each([
    [{}, ['0.00 EUR', '1000000.00 EUR', 'No target date', 'Unavailable'], 0],
    [{ savedAmount: '400.01', progressPercent: '40.00', requiredMonthlySavings: '133.34' }, ['400.01 EUR', '40.00%', '133.34 EUR'], 40],
    [{ status: 'Completed', savedAmount: '50000000.00', remainingAmount: '0.00',
      progressPercent: '100.00', requiredMonthlySavings: '0.00' }, ['Completed', '50000000.00 EUR', '0.00 EUR'], 100],
    [{ progressPercent: '99.99', savedAmount: '999999.99', remainingAmount: '0.01' }, ['Active', '99.99%', '0.01 EUR'], 99.99],
    [{ status: 'Overdue', daysRemaining: -3, targetDate: '2028-01-28' }, ['3 days overdue', 'Unavailable'], 0],
    [{ status: 'Active', savedAmount: '90.00', targetAmount: '100.00', daysRemaining: 0,
      targetDate: '2028-01-31', requiredMonthlySavings: '10.00' }, ['90.00 EUR', 'Due today', 'Due by target date', '10.00 EUR'], 0],
  ] as const)('shows exact API data for %#', (overrides, strings, bar) => {
    TestBed.configureTestingModule({ imports: [GoalCard] });
    const fixture = TestBed.createComponent(GoalCard);
    fixture.componentRef.setInput('goal', { ...goal, ...overrides });
    fixture.detectChanges();
    for (const str of strings) expect(fixture.nativeElement.textContent).toContain(str);
    expect(fixture.nativeElement.querySelector('progress').value).toBe(bar);
  });
});
