import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { WORKSPACE_INSIGHTS } from '../../insights/insights-data';
import type { InsightsData } from '../../insights/insights-engine';
import { Auth } from '../../services/auth';
import { SmartInsightsPage } from './smart-insights';

function data(loss = '5.10'): InsightsData {
  return { currency: 'EUR', asOfDate: '2028-03-16', latestRecordedDay: '2028-02-29', currentMonthExcluded: 0,
    activity: [
      { month: '2028-02', transactions: 1, losses: 1, excluded: 0, grossLosses: loss, wins: '0.00',
        weekendLosses: '0.00', days: 1, lossDays: 1 },
      { month: '2028-01', transactions: 1, losses: 1, excluded: 0, grossLosses: '2.00', wins: '0.00',
        weekendLosses: '0.00', days: 1, lossDays: 1 },
    ], contributions: [], featuredGoal: null, completedGoals: 0,
    baseline: { currency: 'EUR', asOfDate: '2028-03-16', startDate: '2027-03-01', endDate: '2028-02-29',
      monthCount: 12, validTransactionCount: 0, invalidInRangeCount: 0, undatedCount: 0,
      grossLosses: null, wins: null, monthlyBaseline: null, status: 'NoHistory' } };
}

function setup() {
  const owner = signal<object | null>({});
  const get = vi.fn();
  TestBed.configureTestingModule({ imports: [SmartInsightsPage], providers: [provideRouter([]),
    { provide: Auth, useValue: { currentSession: owner } }, { provide: WORKSPACE_INSIGHTS, useValue: { get } }] });
  const fixture = TestBed.createComponent(SmartInsightsPage);
  return { fixture, owner, get, root: fixture.nativeElement as HTMLElement };
}

describe('Smart Insights workspace', () => {
  it('switches the Monthly Recap in memory', () => {
    const { fixture, get, root } = setup();
    get.mockReturnValue(of(data()));
    fixture.detectChanges();
    expect(root.textContent).toContain('February 2028');
    expect(root.textContent).toContain('5.10 EUR');
    const select = root.querySelector('select')!;
    select.value = '2028-01';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(root.querySelector('#monthly-recap')?.nextElementSibling?.textContent).toBe('January 2028');
    expect(root.textContent).toContain('2.00 EUR');
    expect(get).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['Active', '25.00', '225.00', 25],
    ['Overdue', '25.00', '225.00', 25],
    ['Completed', '100.00', '0.00', 100],
    ['Completed', '125.00', '0.00', 100],
  ])('shows authoritative goal values for %s at %s percent', (status, progressPercent, remainingAmount, visual) => {
    const { fixture, get, root } = setup();
    get.mockReturnValue(of({ ...data(), featuredGoal: {
      id: 'goal-1', name: 'Emergency fund', targetAmount: '300.00', savedAmount: '75.00',
      remainingAmount, progressPercent, status,
    } }));
    fixture.detectChanges();
    const progress = root.querySelector('progress')!;
    const card = progress.closest('article')!;
    expect(progress.value).toBe(visual);
    expect(progress.getAttribute('aria-label')).toBe('Emergency fund goal progress');
    expect(progress.getAttribute('aria-valuetext')).toBe(progressPercent + '%');
    expect(card.textContent).toContain(progressPercent + '%');
    expect(card.textContent).toContain(status);
    expect([...card.querySelectorAll('dd')].map(e => e.textContent?.trim()))
      .toEqual(['75.00 EUR', '300.00 EUR', remainingAmount + ' EUR']);
    expect(card.querySelector('button')?.textContent).toContain('Model this goal');
    expect(card.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('keeps unavailable recap money separate from measured zero counts', () => {
    const { fixture, get, root } = setup();
    get.mockReturnValue(of({ ...data(), activity: [] }));
    fixture.detectChanges();
    expect([...root.querySelectorAll('.metric.unavailable dd')].map(e => e.textContent?.trim()))
      .toEqual(['No valid records', 'No valid records', 'No valid records', 'No active entries recorded']);
    expect(root.querySelector('.comparison')?.textContent).toContain('Insufficient records');
    expect(root.querySelectorAll('.metric.unavailable')).toHaveLength(4);
  });

  it('announces loading and recoverable errors and supports retry', () => {
    const { fixture, get, root } = setup();
    const source = new Subject<InsightsData>();
    get.mockReturnValueOnce(source).mockReturnValueOnce(throwError(() => new Error('test')))
      .mockReturnValueOnce(of(data()));
    fixture.detectChanges();
    expect(root.querySelector('[role=status]')?.textContent).toContain('Loading');
    source.error(new Error('test'));
    fixture.detectChanges();
    expect(root.querySelector('[role=status]')?.textContent).toContain('temporarily unavailable');
    root.querySelector('button')!.click();
    fixture.detectChanges();
    root.querySelector('button')!.click();
    fixture.detectChanges();
    expect(root.textContent).toContain('5.10 EUR');
  });

  it('drops prior owner data and ignores stale emissions after session change', () => {
    const { fixture, get, root, owner } = setup();
    const first = new Subject<InsightsData>();
    const second = new Subject<InsightsData>();
    get.mockReturnValueOnce(first).mockReturnValueOnce(second);
    fixture.detectChanges();
    first.next(data('12.34'));
    fixture.detectChanges();
    expect(root.textContent).toContain('12.34 EUR');
    owner.set({});
    first.next(data('99.99'));
    fixture.detectChanges();
    expect(root.textContent).not.toContain('12.34 EUR');
    expect(root.textContent).not.toContain('99.99 EUR');
    second.next(data('67.89'));
    fixture.detectChanges();
    expect(root.textContent).toContain('67.89 EUR');
  });
});
