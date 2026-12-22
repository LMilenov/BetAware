import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router, RouterLink } from '@angular/router';
import { vi } from 'vitest';
import { environment } from '../../../environments/environment';
import { Account } from '../../services/account';
import { Auth } from '../../services/auth';
import { DashboardData } from '../../services/dashboard';
import { Dashboard } from './dashboard';

describe('Dashboard', () => {
  const apiUrl = `${environment.apiUrl}/Dashboard`;
  let fixture: ComponentFixture<Dashboard>;
  let http: HttpTestingController;
  let page: HTMLElement;
  const profileUrl = `${environment.apiUrl}/account/profile`;
  const tokenKey = 'betaware_token';
  const originalProfile = { displayName: 'Original Fixture', email: 'account@example.test', emailVerified: true };
  const updatedProfile = { ...originalProfile, displayName: 'Updated Fixture' };

  function token(subject = 'fixture') {
    const encode = (value: object) => btoa(JSON.stringify(value)).replace(/=/g, '');
    return `${encode({ alg: 'HS512' })}.${encode({
      exp: Math.floor(Date.now() / 1000) + 3600, fullName: originalProfile.displayName, sub: subject,
    })}.c2ln`;
  }

  function signIn(jwt = token()) {
    TestBed.inject(Auth).login({ email: originalProfile.email, password: 'synthetic-password' }).subscribe();
    http.expectOne(`${environment.apiUrl}/Account/login`).flush({ token: jwt });
    fixture.detectChanges();
  }

  function displayedName() {
    return page.querySelector('.user-details strong')?.textContent?.trim();
  }

  function data(overrides: Partial<DashboardData> = {}): DashboardData {
    return {
      currency: 'EUR', totalTransactions: 0, undatedTransactions: 0, totalWon: 0, totalLost: 0, netResult: 0,
      winCount: 0, lossCount: 0, winRate: 0, averageWin: 0, averageLoss: 0,
      biggestWin: 0, biggestLoss: 0, monthlyStatistics: [], categoryStatistics: [],
      investmentPotential: [],
      ...overrides
    };
  }

  function expectPeriod(startDate: string, endDate = '2026-02-15') {
    const request = http.expectOne(req => req.method === 'GET' && req.url === apiUrl);
    expect(request.request.params.keys()).toEqual(['years', 'startDate', 'endDate']);
    expect(request.request.params.get('years')).toBe('1');
    expect(request.request.params.get('startDate')).toBe(startDate);
    expect(request.request.params.get('endDate')).toBe(endDate);
    return request;
  }

  function selectPeriod(months: number | 'custom'): void {
    const select = page.querySelector('select')!;
    select.value = String(months);
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  function setupDashboard() {
    TestBed.configureTestingModule({
      imports: [Dashboard],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()]
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Dashboard);
    page = fixture.nativeElement;
    fixture.detectChanges();
  }

  beforeEach(() => {
    localStorage.removeItem(tokenKey);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 1, 15, 12));
    setupDashboard();
  });

  afterEach(() => {
    localStorage.removeItem(tokenKey);
    vi.useRealTimers();
    http.match(req => req.url.endsWith('/financial-goals/dashboard-summary'));
    for (const request of http.match(req => req.url.endsWith('/smart-insights'))) {
      if (!request.cancelled) request.flush(null, { status: 503, statusText: 'Synthetic' });
    }
    http.verify();
  });

  it('updates the displayed profile immediately and ignores a read started before the save', () => {
    expectPeriod('2025-03-01').flush(data());
    const jwt = token();
    signIn(jwt);
    const oldRead = http.expectOne({ method: 'GET', url: profileUrl });
    TestBed.inject(Account).updateDisplayName(updatedProfile.displayName).subscribe();
    http.expectOne({ method: 'PUT', url: profileUrl }).flush(updatedProfile);
    fixture.detectChanges();
    expect(displayedName()).toBe('Updated Fixture');

    oldRead.flush(originalProfile);
    fixture.detectChanges();
    expect(displayedName()).toBe('Updated Fixture');
    expect(TestBed.inject(Auth).getToken()).toBe(jwt);
    expect(localStorage.getItem(tokenKey)).toBe(jwt);
  });

  it('preserves the current name and session after a failed profile update', () => {
    expectPeriod('2025-03-01').flush(data());
    signIn();
    http.expectOne({ method: 'GET', url: profileUrl }).flush(originalProfile);
    TestBed.inject(Account).updateDisplayName(updatedProfile.displayName).subscribe({ error: () => {} });
    http.expectOne({ method: 'PUT', url: profileUrl }).flush({}, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    expect(displayedName()).toBe('Original Fixture');
    expect(TestBed.inject(Auth).isLoggedIn()).toBe(true);
  });

  it('loads the persisted name after restoration, clears it on logout and loads it after login again', () => {
    expectPeriod('2025-03-01').flush(data());
    fixture.destroy();
    http.match(req => req.url.endsWith('/financial-goals/dashboard-summary'));
    for (const request of http.match(req => req.url.endsWith('/smart-insights'))) {
      if (!request.cancelled) request.flush(null, { status: 503, statusText: 'Synthetic' });
    }
    http.verify();
    TestBed.resetTestingModule();
    localStorage.setItem(tokenKey, token());
    setupDashboard();
    expectPeriod('2025-03-01').flush(data());
    http.expectOne({ method: 'GET', url: profileUrl }).flush(updatedProfile);
    fixture.detectChanges();
    expect(displayedName()).toBe('Updated Fixture');

    TestBed.inject(Auth).logout();
    fixture.detectChanges();
    expect(displayedName()).toBe('Logged-in user');
    signIn();
    http.expectOne({ method: 'GET', url: profileUrl }).flush(updatedProfile);
    fixture.detectChanges();
    expect(displayedName()).toBe('Updated Fixture');
  });

  it('ignores a successful save response from a replaced session', () => {
    expectPeriod('2025-03-01').flush(data());
    signIn();
    http.expectOne({ method: 'GET', url: profileUrl }).flush(originalProfile);
    TestBed.inject(Account).updateDisplayName(updatedProfile.displayName).subscribe();
    const previousSave = http.expectOne({ method: 'PUT', url: profileUrl });
    signIn(token('other-fixture'));
    http.expectOne({ method: 'GET', url: profileUrl }).flush({ ...originalProfile, displayName: 'Other Fixture' });
    previousSave.flush(updatedProfile);
    fixture.detectChanges();
    expect(displayedName()).toBe('Other Fixture');
  });

  it('uses one request for each of the 12, 6 and 3 month periods', () => {
    expect(page.querySelector('select')?.value).toBe('12');
    expectPeriod('2025-03-01').flush(data());
    selectPeriod(6);
    expectPeriod('2025-09-01').flush(data());
    selectPeriod(3);
    expectPeriod('2025-12-01').flush(data());
    fixture.detectChanges();
    const link = fixture.debugElement.queryAll(By.directive(RouterLink))
      .find(element => element.injector.get(RouterLink).urlTree?.toString() === '/investments');
    expect(link?.nativeElement.textContent).toContain('all-time losses');
  });

  it('uses the browser calendar for a new year at local midnight', () => {
    expectPeriod('2025-03-01').flush(data());
    vi.setSystemTime(new Date(2026, 0, 1, 0, 15));
    selectPeriod(3);
    const request = http.expectOne(req => req.method === 'GET' && req.url === apiUrl);
    expect(request.request.params.get('startDate')).toBe('2025-11-01');
    expect(request.request.params.get('endDate')).toBe('2026-01-01');
    request.flush(data());
  });

  it('renders cross-year, zero-value months and all category transaction counts', () => {
    expectPeriod('2025-03-01').flush(data());
    selectPeriod(3);
    expectPeriod('2025-12-01').flush(data({
      totalTransactions: 2, totalLost: 37, totalWon: 60, netResult: 23,
      monthlyStatistics: [
        { currency: 'EUR', year: 2025, month: 12, totalLost: 37, totalWon: 0, netResult: -37 },
        { currency: 'EUR', year: 2026, month: 1, totalLost: 0, totalWon: 0, netResult: 0 },
        { currency: 'EUR', year: 2026, month: 2, totalLost: 0, totalWon: 60, netResult: 60 }
      ],
      categoryStatistics: [
        { currency: 'EUR', category: 'SportsBetting', totalTransactions: 2, totalWon: 60, totalLost: 37, netResult: 23 }
      ]
    }));
    fixture.detectChanges();
    expect([...page.querySelectorAll('.net-chart-label')].map(label => label.textContent?.trim()))
      .toEqual(["Dec '25", "Jan '26", "Feb '26"]);
    expect(page.querySelector('.neutral-point title')?.textContent).toContain('0.00 EUR');
    expect(page.querySelector('.negative-point title')?.textContent).toContain('-37.00 EUR');
    expect(page.querySelector('.positive-point title')?.textContent).toContain('60.00 EUR');
    expect(page.querySelector('.category-details')?.textContent).toContain('37.00 EUR');
    expect(page.querySelector('.category-details')?.textContent).toContain('2 total transactions');
  });

  it('distinguishes an empty period from one with wins and no losses', () => {
    expectPeriod('2025-03-01').flush(data());
    fixture.detectChanges();
    expect(page.textContent).toContain('No recorded transactions in this period.');
    selectPeriod(6);
    expectPeriod('2025-09-01').flush(data({ totalTransactions: 1, totalWon: 60, netResult: 60 }));
    fixture.detectChanges();
    expect(page.textContent).toContain('60.00 EUR');
    expect(page.textContent).toContain('No recorded losses in this period.');
    expect(page.textContent).not.toContain('No recorded transactions in this period.');
  });

  it('cancels older requests and keeps data, loading and errors scoped to the latest period', () => {
    const previous = expectPeriod('2025-03-01');
    selectPeriod(6);
    const middle = expectPeriod('2025-09-01');
    selectPeriod(3);
    const latest = expectPeriod('2025-12-01');
    expect(previous.cancelled).toBe(true);
    expect(middle.cancelled).toBe(true);
    expect(page.textContent).toContain('Loading monthly statistics');

    latest.flush(data({ totalWon: 60 }));
    expect(() => previous.flush(data({ totalWon: 99 }))).toThrow(/cancelled/);
    fixture.detectChanges();
    expect(page.textContent).toContain('60.00 EUR');
    expect(page.textContent).not.toContain('99.00 EUR');
    expect(page.textContent).not.toContain('Loading monthly statistics');

    selectPeriod(12);
    expect(page.textContent).not.toContain('60.00 EUR');
    expectPeriod('2025-03-01').flush({}, { status: 500, statusText: 'Server error' });
    fixture.detectChanges();
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('Unable to load dashboard data');
    expect(page.querySelector('.monthly-chart')).toBeNull();
    expect(page.textContent).not.toContain('No recorded transactions in this period.');

    selectPeriod(6);
    expect(page.querySelector('[role="alert"]')).toBeNull();
    expect(page.textContent).toContain('Loading category statistics');
    expectPeriod('2025-09-01').flush(data());
    fixture.detectChanges();
    expect(page.textContent).toContain('No recorded transactions in this period.');
  });
  function customDates(start: string, end: string): void {
    page.querySelector<HTMLInputElement>('#dashboard-start-date')!.value = start;
    page.querySelector<HTMLInputElement>('#dashboard-end-date')!.value = end;
    page.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    fixture.detectChanges();
  }

  it('requests exactly 24 local calendar months and gives months distinct positions across years', () => {
    expectPeriod('2025-03-01').flush(data());
    selectPeriod(24);
    const months = Array.from({ length: 24 }, (_, i) => {
      const month = new Date(2024, 2 + i, 1);
      return {
        currency: 'EUR', year: month.getFullYear(), month: month.getMonth() + 1,
        totalLost: 10, totalWon: 0, netResult: -10
      };
    });
    expectPeriod('2024-03-01').flush(data({ monthlyStatistics: months }));
    fixture.detectChanges();
    expect(page.querySelectorAll('.net-chart circle')).toHaveLength(24);
    const labels = [...page.querySelectorAll('.net-chart-label')].map(element => element.textContent?.trim());
    expect(labels).toHaveLength(12);
    expect(labels[0]).toBe("Mar '24");
    expect(labels.at(-1)).toBe("Feb '26");
  });

  it('applies one custom range to totals and both charts and resets to the default preset', () => {
    expectPeriod('2025-03-01').flush(data());
    selectPeriod('custom');
    http.expectNone(() => true);
    customDates('2024-02-29', '2026-01-03');
    expectPeriod('2024-02-29', '2026-01-03').flush(data({
      totalLost: 37, netResult: -37, totalTransactions: 1,
      monthlyStatistics: [{ currency: 'EUR', year: 2024, month: 2, totalLost: 37, totalWon: 0, netResult: -37 }],
      categoryStatistics: [{ currency: 'EUR', category: 'Casino', totalTransactions: 1, totalLost: 37, totalWon: 0, netResult: -37 }]
    }));
    fixture.detectChanges();
    expect(page.querySelector('.date-range-status')?.textContent).toContain('29 Feb 2024 – 03 Jan 2026');
    expect(page.querySelector('.stats-grid')?.textContent).toContain('37.00 EUR');
    expect(page.querySelector('.negative-point title')?.textContent).toContain('-37.00 EUR');
    expect(page.querySelector('.category-details')?.textContent).toContain('37.00 EUR');
    customDates('2024-02-29', '2026-01-03');
    http.expectNone(() => true);
    [...page.querySelectorAll('form button')].find(button => button.textContent?.trim() === 'Reset')
      ?.dispatchEvent(new MouseEvent('click'));
    fixture.detectChanges();
    expect(page.querySelector('select')?.value).toBe('12');
    expect(page.querySelector('#dashboard-start-date')).toBeNull();
    expectPeriod('2025-03-01').flush(data());
  });

  it.each([
    ['', '2024-02-29', 'Enter a valid'],
    ['2023-02-29', '2024-02-29', 'Enter a valid'],
    ['2024-03-01', '2024-02-29', 'on or after'],
    ['2024-02-29', '2026-02-01', 'at most 24']
  ])('does not request invalid custom dates %s through %s', (start, end, message) => {
    expectPeriod('2025-03-01').flush(data());
    selectPeriod('custom');
    customDates(start, end);
    expect(page.querySelector('#dashboard-date-error')?.textContent).toContain(message);
    http.expectNone(() => true);
  });

  it('shows API validation and cancels pending requests across custom and preset modes', () => {
    const initial = expectPeriod('2025-03-01');
    selectPeriod('custom');
    expect(initial.cancelled).toBe(true);
    customDates('2024-02-29', '2024-03-01');
    expectPeriod('2024-02-29', '2024-03-01').flush({
      errors: { EndDate: ['Server rejected this range.'] }
    }, { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();
    expect(page.querySelector('#dashboard-date-error')?.textContent).toContain('Server rejected this range.');
    customDates('2024-03-01', '2024-04-01');
    const obsolete = expectPeriod('2024-03-01', '2024-04-01');
    selectPeriod(6);
    expect(obsolete.cancelled).toBe(true);
    expectPeriod('2025-09-01').flush(data());
    fixture.detectChanges();
    expect(page.querySelector('#dashboard-date-error')).toBeNull();
  });
  it('keeps the financial overview without the preview badge', () => {
    expectPeriod('2025-03-01').flush(data());
    fixture.detectChanges();
    expect(page.textContent).toContain('Financial overview');
    expect(page.textContent).toContain('Your recorded gambling activity');
    expect(page.textContent).not.toContain('UI PREVIEW');
  });

  it('reports a rate-limited goal summary without retrying it or hiding transaction statistics', () => {
    expectPeriod('2025-03-01').flush(data({ totalTransactions: 4 }));
    signIn();
    http.expectOne(profileUrl).flush(originalProfile);
    http.expectOne(r => r.url.endsWith('/financial-goals/dashboard-summary'))
      .flush(null, { status: 429, statusText: 'Too Many Requests' });
    fixture.detectChanges();
    expect(page.querySelector('app-dashboard-goals [role="alert"]')?.textContent).toContain('Please try again shortly');
    expect(page.textContent).toContain('Financial overview');
    selectPeriod(6);
    expectPeriod('2025-09-01').flush(data());
    http.expectNone(r => r.url.endsWith('/financial-goals/dashboard-summary'));
  });

  it('keeps the goal summary independent of transaction filters and retries its own errors', () => {
    expectPeriod('2025-03-01').flush(data({ totalTransactions: 4 }));
    signIn();
    http.expectOne(profileUrl).flush(originalProfile);
    const summary = () => http.expectOne(r => r.url.endsWith('/financial-goals/dashboard-summary'));
    summary().flush({}, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(page.textContent).toContain('Financial Goals are temporarily unavailable');
    expect(page.textContent).toContain('Financial overview');
    selectPeriod(6);
    expectPeriod('2025-09-01').flush(data());
    http.expectNone(r => r.url.endsWith('/financial-goals/dashboard-summary'));
    [...page.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Retry goals')!.click();
    summary().flush({ activeCount: 2, overdueCount: 1, completedCount: 3, featuredGoal: {
      id: 'travel', name: 'Travel plan', category: 'Travel', savedAmount: '80.00', targetAmount: '100.00',
      remainingAmount: '20.00', progressPercent: '80.00',
    } });
    fixture.detectChanges();
    expect(page.textContent).toContain('Incomplete: 2 · Overdue: 1 · Completed: 3');
    expect(page.textContent).toContain('Travel plan');
    expect(page.querySelector('app-dashboard-goals [data-category="Travel"] svg')).toBeTruthy();
    expect(page.querySelectorAll('app-dashboard-goals .goal-values strong')).toHaveLength(3);
    expect(page.textContent).toContain('Remaining: 20.00 EUR');
    const action = page.querySelector<HTMLButtonElement>('app-dashboard-goals button.primary-action')!;
    expect(action.textContent?.trim()).toBe('Model this goal');
    expect(action.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    const model = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    action.click();
    expect(model).toHaveBeenCalledWith('/what-if', {
      info: { whatIfGoal: 'travel', owner: TestBed.inject(Auth).currentSession() },
    });
    model.mockRestore();
    http.expectNone(apiUrl);
  });

});
