import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Auth } from '../../services/auth';
import type { HistoricalBaselineStatus, WhatIfHistoricalBaselineDto } from '../../simulation/what-if.models';
import { WhatIfPage } from './what-if';

const historical: WhatIfHistoricalBaselineDto = {
  status: 'Available', currency: 'EUR', monthlyBaseline: '100.00', grossLosses: '1500.00', wins: '300.00',
  asOfDate: '2028-01-31', startDate: '2027-01-01', endDate: '2027-12-31',
  monthCount: 12, invalidInRangeCount: 2, undatedCount: 1, validTransactionCount: 2,
};
const goals = [
  { id: 'travel', name: 'Travel', status: 'Active', remainingAmount: '31.00', targetDate: '2028-02-01' },
  { id: 'complete', name: 'Reserve', status: 'Completed', remainingAmount: '0.00', targetDate: null },
];

describe('What If page', () => {
  let fixture: ComponentFixture<WhatIfPage>;
  let http: HttpTestingController;
  let root: HTMLElement;
  let session: ReturnType<typeof signal<object | null>>;
  const detect = () => fixture.detectChanges();
  const view = () => root.textContent ?? '';
  const historyRequest = () => http.expectOne(r => r.url.endsWith('/historical-baseline') && r.method === 'GET');
  const goalRequest = () => http.expectOne(r => r.url.endsWith('/financial-goals') && r.method === 'GET');

  function control(label: string, value: string, index = 0): void {
    const field = [...root.querySelectorAll('label')].filter(el => el.textContent?.trim().startsWith(label))[index];
    const input = field.querySelector<HTMLInputElement | HTMLSelectElement>('input,select')!;
    input.value = value;
    input.dispatchEvent(new Event(input.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    detect();
  }

  function button(label: string): HTMLButtonElement {
    return [...root.querySelectorAll('button')].find(el => el.textContent?.trim() === label)!;
  }

  function click(label: string): void {
    button(label).click();
    detect();
  }

  function loaded(data = historical): void {
    const history = historyRequest();
    const list = goalRequest();
    expect(history.request.params.keys()).toEqual(['timeZone']);
    expect(list.request.params.keys()).toEqual(['timeZone']);
    expect([history.request.body, list.request.body]).toEqual([null, null]);
    history.flush(data);
    list.flush({ items: goals });
    detect();
  }

  beforeEach(() => {
    session = signal<object | null>({});
    TestBed.configureTestingModule({ imports: [WhatIfPage], providers: [
      provideHttpClient(), provideHttpClientTesting(), { provide: Auth, useValue: { currentSession: session } },
    ] });
    fixture = TestBed.createComponent(WhatIfPage);
    root = fixture.nativeElement;
    http = TestBed.inject(HttpTestingController);
    detect();
  });

  afterEach(() => {
    fixture.destroy();
    http.verify();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('separates historical losses, wins and the monthly baseline', () => {
    loaded();
    expect(root.querySelector('.baseline .loss')?.textContent).toContain('1500.00 EUR');
    expect(root.querySelector('.baseline .win')?.textContent).toContain('300.00 EUR');
    expect(root.querySelector('.baseline .average')?.textContent).toContain('100.00 EUR');
  });

  it('shows authenticated history, its full period, exclusions and the annual equivalent', () => {
    expect(view()).toContain('Loading historical baseline');
    loaded();
    expect(view()).toContain('01 Jan 2027 – 31 Dec 2027');
    expect(view()).toContain('12 completed months');
    expect(view()).toContain('2 invalid in this period and 1 undated');
    expect(view()).toContain('1500.00 EUR');
    expect(view()).toContain('25.00 EUR');
    expect(view()).toContain('300.00 EUR');
  });

  it.each([
    ['Available', '0.00', 'Zero is a valid historical baseline'],
    ['NoHistory', null, 'No usable recorded activity'],
    ['Unavailable', null, 'Reliable historical data is unavailable'],
    ['AboveLimit', null, 'Historical baseline exceeds'],
  ] as const)('presents %s explicitly and allows Manual', (status: HistoricalBaselineStatus, monthlyBaseline, message) => {
    loaded({ ...historical, status, monthlyBaseline });
    expect(view()).toContain(message);
    expect(root.querySelectorAll('dl').length).toBe(status === 'Available' ? 1 : 0);
    control('Baseline source', 'Manual');
    control('Monthly baseline', '20');
    expect(view()).toContain('5.00 EUR');
  });

  it('announces blocked financial reads and keeps the Manual simulator usable without retries', () => {
    historyRequest().flush(null, { status: 429, statusText: 'Too Many Requests' });
    goalRequest().flush(null, { status: 429, statusText: 'Too Many Requests' });
    detect();
    expect([...root.querySelectorAll('[role="alert"]')].map(e => e.textContent))
      .toEqual([expect.stringContaining('Please try again shortly'), expect.stringContaining('Please try again shortly')]);
    control('Baseline source', 'Manual');
    control('Monthly baseline', '20');
    expect(view()).toContain('5.00 EUR');
    control('Baseline source', 'Historical');
    http.expectNone(() => true);
    click('Retry historical data');
    historyRequest().flush(historical);
    detect();
    expect(view()).toContain('25.00 EUR');
  });

  it('retries infrastructure failures explicitly and keeps Manual usable when the goal list fails', () => {
    historyRequest().flush(null, { status: 503, statusText: 'Unavailable' });
    goalRequest().flush(null, { status: 503, statusText: 'Unavailable' });
    detect();
    expect(view()).toContain('Could not load historical data');
    expect(view()).toContain('Could not load financial goals');
    expect(root.querySelector('dl')).toBeNull();
    click('Retry historical data');
    historyRequest().flush(historical);
    detect();
    control('Baseline source', 'Manual');
    control('Monthly baseline', '10.05');
    expect(view()).toContain('2.51 EUR');
  });

  it.each(['', '-1', '1.001', '1e3', '100000.01', '1,001'])('does not display stale projections for invalid amount %j', raw => {
    loaded();
    control('Baseline source', 'Manual');
    control('Monthly baseline', '15.00');
    expect(root.querySelector('dl')).not.toBeNull();
    control('Monthly baseline', raw);
    expect(root.querySelector('dl')).toBeNull();
    expect(root.querySelector('input[aria-invalid="true"]')).not.toBeNull();
  });

  it('uses exact half-cent rounding, goal shortfall and a horizon-independent annual equivalent without API calls', () => {
    loaded();
    control('Baseline source', 'Manual');
    control('Monthly baseline', '10.05');
    control('Reduction (%)', '50.00');
    control('Horizon', '6');
    control('Financial goal', 'travel');
    for (const result of ['5.03 EUR', '60.36 EUR', '30.18 EUR', '0.82 EUR', '7 months', 'beyond this horizon'])
      expect(view()).toContain(result);
    expect(view()).not.toContain('Projected completion:');
    expect(root.querySelector<HTMLInputElement>('input[type=range]')!.value).toBe('5000');
    control('Reduction slider', '4999');
    expect([...root.querySelectorAll('input')].some(input => input.value === '49.99')).toBe(true);
    control('Monthly baseline', '0.01');
    expect(root.querySelector('dl')!.textContent).toContain('0.00 EUR');
    expect(view()).toContain('unreachable');
    control('Reduction slider', '5000');
    expect(view()).toContain('0.01 EUR');
    control('Reduction slider', '1');
    expect([...root.querySelectorAll('input')].some(input => input.value === '0.01')).toBe(true);
    control('Financial goal', 'complete');
    expect(view()).toContain('Goal completed');
    control('Reduction (%)', '0');
    expect(root.querySelector('dl')!.textContent).toContain('0.00 EUR');
  });

  it('uses the server calendar anchor and compares the projected date against the deadline', () => {
    loaded();
    control('Financial goal', 'travel');
    expect(view()).toContain('Projected completion: 31 Mar 2028');
    expect(view()).toContain('After the target date');
  });

  it('supports zero, maximum and invalid horizons without carrying old results', () => {
    loaded();
    control('Baseline source', 'Manual');
    control('Monthly baseline', '0');
    expect(root.querySelector('dl')!.textContent).toContain('0.00 EUR');
    control('Monthly baseline', '100000');
    control('Reduction (%)', '100');
    control('Horizon', '120');
    expect(view()).toContain('12000000.00 EUR');
    for (const invalid of ['0', '121', '1.5', '', '1e2']) {
      control('Horizon', invalid);
      expect(root.querySelector('dl')).toBeNull();
    }
  });

  it('keeps three independently editable comparisons on a shared horizon and prevents a fourth', () => {
    loaded();
    click('Add comparison');
    click('Add comparison');
    expect(button('Add comparison').disabled).toBe(true);
    expect(root.querySelectorAll('polyline')).toHaveLength(3);
    control('Baseline source', 'Manual', 2);
    control('Monthly baseline', '10.05');
    control('Reduction (%)', '50', 2);
    control('Horizon', '6');
    expect([...root.querySelectorAll('dl')].map(el => el.textContent)).toEqual([
      expect.stringContaining('150.00 EUR'), expect.stringContaining('150.00 EUR'), expect.stringContaining('30.18 EUR'),
    ]);
    click('Remove');
    expect(root.querySelectorAll('polyline')).toHaveLength(2);
    expect(button('Add comparison').disabled).toBe(false);
  });

  it('cancels the previous session and clears input, comparisons and private data on account changes', () => {
    const oldHistory = historyRequest();
    const oldGoals = goalRequest();
    control('Horizon', '100');
    click('Add comparison');
    session.set({});
    detect();
    expect(oldHistory.cancelled).toBe(true);
    expect(oldGoals.cancelled).toBe(true);
    loaded({ ...historical, monthlyBaseline: '0.00' });
    expect(view()).not.toContain('Comparison 1');
    expect(view()).toContain('Total after 12 months');
    session.set(null);
    detect();
    expect(view()).not.toContain('Travel');
    expect(root.querySelector('dl')).toBeNull();
  });

  it('cancels a pending history when leaving Historical and reuses a completed response in this lifecycle', () => {
    const pending = historyRequest();
    goalRequest().flush({ items: goals });
    control('Baseline source', 'Manual');
    expect(pending.cancelled).toBe(true);
    control('Baseline source', 'Historical');
    historyRequest().flush(historical);
    detect();
    control('Baseline source', 'Manual');
    control('Baseline source', 'Historical');
    expect(view()).toContain('100.00 EUR');
    http.expectNone(() => true);
  });

  it('refreshes the IANA context on a timezone change and uses only the replacement requests', () => {
    const pending = historyRequest();
    const list = goalRequest();
    const nextZone = pending.request.params.get('timeZone') === 'Asia/Tokyo' ? 'Europe/Sofia' : 'Asia/Tokyo';
    const format = Intl.DateTimeFormat;
    vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(function (locale, options) {
      return format(locale, { timeZone: nextZone, ...options });
    });
    window.dispatchEvent(new Event('focus'));
    expect(pending.cancelled).toBe(true);
    expect(list.cancelled).toBe(true);
    for (const request of [historyRequest(), goalRequest()]) {
      expect(request.request.params.get('timeZone')).toBe(nextZone);
      request.flush(request.request.url.endsWith('/financial-goals') ? { items: goals } : historical);
    }
  });

  it('keeps simulations out of browser storage and cancels reads when the page is destroyed', () => {
    const persist = vi.spyOn(Storage.prototype, 'setItem');
    const pending = historyRequest();
    const list = goalRequest();
    click('Add comparison');
    control('Baseline source', 'Manual');
    control('Monthly baseline', '17.03');
    expect(persist).not.toHaveBeenCalled();
    fixture.destroy();
    expect(pending.cancelled).toBe(true);
    expect(list.cancelled).toBe(true);
  });

  it('refreshes and cancels stale reads on a calendar boundary, without polling on an unchanged day', () => {
    const pending = historyRequest();
    const list = goalRequest();
    window.dispatchEvent(new Event('focus'));
    http.expectNone(() => true);
    vi.setSystemTime(new Date(Date.now() + 2 * 86_400_000));
    window.dispatchEvent(new Event('focus'));
    expect(pending.cancelled).toBe(true);
    expect(list.cancelled).toBe(true);
    loaded();
  });
});
