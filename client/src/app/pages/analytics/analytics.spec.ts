import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { environment } from '../../../environments/environment';
import { routes } from '../../app.routes';
import { authInterceptor } from '../../interceptors/auth-interceptor';
import { AnalyticsResponse } from '../../services/analytics';
import { Auth } from '../../services/auth';
import { Analytics } from './analytics';

const url = `${environment.apiUrl}/analytics`;
const storageKey = 'betaware_token';

function jwt(subject = 'fixture') {
  const encode = (value: object) => btoa(JSON.stringify(value)).replace(/=/g, '');
  return `${encode({ alg: 'HS512' })}.${encode({
    exp: Math.floor(Date.now() / 1000) + 3600, sub: subject,
  })}.c2ln`;
}

function response(request: TestRequest, overrides: Partial<AnalyticsResponse> = {}): AnalyticsResponse {
  const period = {
    startDate: request.request.params.get('startDate')!,
    endDate: request.request.params.get('endDate')!,
  };
  const summary = {
    totalWins: '9007199254740993.19', totalLosses: '9007199254740994.20', netResult: '-1.01',
    transactionCount: 2, winCount: 1, lossCount: 1,
    largestIndividualLoss: '9007199254740994.20', averageMonthlyNetLoss: '0.00',
    fullMonthsUsedForAverage: 1,
  };
  return {
    currency: 'EUR', period, summary, monthly: [], yearly: [],
    comparison: {
      mode: 'previousCalendarMonths', period: { startDate: '2024-01-01', endDate: '2024-12-31' },
      summary, winsDelta: '1.00', lossesDelta: '0.00', netResultDelta: '-0.01',
      winsChangePercent: null, lossesChangePercent: '-10.01',
    },
    dataQuality: { undatedTransactionCountAllTime: 0, excludedInvalidRecordCount: 0, comparisonExcludedInvalidRecordCount: 0 },
    ...overrides,
  };
}

describe('Analytics page', () => {
  let fixture: ComponentFixture<Analytics>;
  let http: HttpTestingController;
  let page: HTMLElement;
  let token: string;

  function expectPeriod(startDate: string, endDate = '2026-02-15') {
    const req = http.expectOne(request => request.url === url);
    expect(req.request.method).toBe('GET');
    expect(req.request.params.keys()).toEqual(['startDate', 'endDate', 'timeZone']);
    expect(req.request.params.get('startDate')).toBe(startDate);
    expect(req.request.params.get('endDate')).toBe(endDate);
    expect(req.request.params.get('timeZone')).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
    return req;
  }

  function flush(req: TestRequest, overrides?: Partial<AnalyticsResponse>) {
    req.flush(response(req, overrides));
    fixture.detectChanges();
  }

  function select(value: string) {
    const select = page.querySelector('select')!;
    select.value = value;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  function custom(start: string, end: string) {
    [...page.querySelectorAll<HTMLInputElement>('input[type="date"]')].forEach((input, index) => {
      input.value = index === 0 ? start : end;
      input.dispatchEvent(new Event('input'));
    });
    fixture.detectChanges();
    http.expectNone(request => request.url === url);
    page.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    fixture.detectChanges();
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 1, 15, 12));
    token = jwt();
    localStorage.setItem(storageKey, token);
    TestBed.configureTestingModule({
      imports: [Analytics],
      providers: [provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting()],
    });
    fixture = TestBed.createComponent(Analytics);
    http = TestBed.inject(HttpTestingController);
    page = fixture.nativeElement;
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    http.verify();
    localStorage.removeItem(storageKey);
    vi.useRealTimers();
  });

  it('loads the calendar default through the authenticated HTTP pipeline and preserves exact amounts', () => {
    expect(page.querySelector('select')!.value).toBe('12');
    expect(page.textContent).toContain('Loading analytics');
    const req = expectPeriod('2025-03-01');
    expect(req.request.headers.get('Authorization')).toBe(`Bearer ${token}`);
    flush(req);
    expect(page.textContent).toContain('01 Mar 2025 – 15 Feb 2026');
    expect(page.textContent).toContain('Net Loss');
    expect(page.textContent).toContain('1.01 EUR');
    expect(page.textContent).toContain('9007199254740993.19 EUR');
    expect(page.textContent).toContain('9007199254740994.20 EUR');
    expect(page.textContent).toContain('0.00 EUR');
    expect(page.textContent).toContain('1 full month in period');
    expect(page.textContent).toContain('+1.00 EUR');
    expect(page.textContent).toContain('-10.01%');
    expect(page.textContent).toContain('Percentage unavailable');
    expect(page.textContent).toContain('previous equivalent full calendar months');
    expect(localStorage.length).toBe(1);
  });

  it.each([
    ['-1.01', 'Net Loss', 'loss', '1.01 EUR'],
    ['54.01', 'Net Gain', 'gain', '54.01 EUR'],
    ['0.00', 'Net Result', 'info', '0.00 EUR'],
  ])('features %s with its label, local icon and correct semantic tone', (net, label, tone, amount) => {
    const req = expectPeriod('2025-03-01');
    const data = response(req);
    flush(req, { summary: { ...data.summary, netResult: net } });
    const card = page.querySelector('[data-metric="net"]')!;
    expect(card.classList.contains('featured')).toBe(true);
    expect(card.getAttribute('data-tone')).toBe(tone);
    expect(card.querySelector('dt')?.textContent?.trim()).toBe(label);
    expect(card.querySelector('dd')?.textContent?.trim()).toBe(amount);
    expect(card.querySelector('app-ui-icon svg')?.getAttribute('aria-hidden')).toBe('true');
    const paths = [...page.querySelectorAll('.metric svg path')].map(path => path.getAttribute('d'));
    expect(paths).toHaveLength(6);
    expect(new Set(paths).size).toBe(6);
  });

  it('styles an increase in losses as a loss and treats increased wins neutrally', () => {
    const req = expectPeriod('2025-03-01');
    const data = response(req);
    flush(req, {
      summary: { ...data.summary, largestIndividualLoss: null },
      comparison: { ...data.comparison, winsDelta: '101.78', lossesDelta: '10.77', netResultDelta: '-3.32',
        winsChangePercent: null, lossesChangePercent: '20.00' },
    });
    const results = [...page.querySelectorAll('.comparison-results > div')];
    expect(results.map(row => row.getAttribute('data-tone'))).toEqual(['info', 'loss', 'loss']);
    expect(results[0].querySelector('.unavailable')?.textContent).toBe('Percentage unavailable');
    expect(results[1].textContent).toContain('+10.77 EUR');
    expect(page.querySelector('[data-metric="largest"] .unavailable')?.textContent?.trim()).toBe('Unavailable');
  });

  it('keeps native controls labelled and associates validation with the date inputs', () => {
    flush(expectPeriod('2025-03-01'));
    expect(page.querySelector('select')?.labels?.[0].textContent).toContain('Period');
    select('custom');
    custom('2026-02-02', '2026-02-01');
    const inputs = [...page.querySelectorAll<HTMLInputElement>('input[type="date"]')];
    expect(inputs.map(input => input.labels?.[0].textContent?.trim())).toEqual(['Start date', 'End date']);
    expect(inputs.every(input => input.getAttribute('aria-invalid') === 'true')).toBe(true);
    const alertId = inputs[0].getAttribute('aria-describedby');
    expect(page.querySelector('#' + alertId)?.getAttribute('role')).toBe('alert');
    expect(page.querySelector('button[type="submit"]')?.textContent).toContain('Apply dates');
  });

  it('requests every newly applied preset once and cancels superseded requests', () => {
    const old = expectPeriod('2025-03-01');
    select('3');
    expect(old.cancelled).toBe(true);
    const three = expectPeriod('2025-12-01');
    select('6');
    expect(three.cancelled).toBe(true);
    flush(expectPeriod('2025-09-01'));
    select('6');
    http.expectNone(request => request.url === url);
    select('24');
    flush(expectPeriod('2024-03-01'));
    select('12');
    flush(expectPeriod('2025-03-01'));
    expect(page.textContent).toContain('01 Mar 2025 – 15 Feb 2026');
  });

  it('updates all plots from one response and clears them during load and logout', () => {
    const first = expectPeriod('2025-03-01');
    const renderPlots = (request: TestRequest, year: number) => {
      const data = response(request);
      const period = {
        year, startDate: data.period.startDate, endDate: data.period.endDate, isPartial: true,
        totals: data.summary,
      };
      flush(request, { monthly: [{ ...period, month: 1 }], yearly: [period] });
    };
    renderPlots(first, 2025);
    expect(page.querySelectorAll('app-analytics-chart svg')).toHaveLength(3);
    expect(page.querySelector('#yearly-financial-title')).not.toBeNull();
    select('3');
    const old = expectPeriod('2025-12-01');
    expect(page.querySelectorAll('app-analytics-chart svg')).toHaveLength(0);
    select('6');
    expect(old.cancelled).toBe(true);
    renderPlots(expectPeriod('2025-09-01'), 2026);
    expect(page.querySelectorAll('app-analytics-chart svg')).toHaveLength(3);
    expect(page.querySelector('app-analytics-chart tbody th')?.textContent).toBe('Jan 2026');
    http.expectNone(request => request.url === url);
    TestBed.inject(Auth).logout();
    fixture.detectChanges();
    expect(page.querySelectorAll('app-analytics-chart svg')).toHaveLength(0);
  });

  it('renders insights from the current response only and removes them when the session is replaced', () => {
    flush(expectPeriod('2025-03-01'));
    expect(page.querySelector('app-smart-insights h2')?.textContent).toBe('Smart Insights');
    expect(page.querySelector('app-smart-insights')?.textContent).toContain('Recorded net loss');

    select('3');
    const old = expectPeriod('2025-12-01');
    expect(page.querySelector('app-smart-insights')).toBeNull();
    select('6');
    expect(old.cancelled).toBe(true);
    const latest = expectPeriod('2025-09-01');
    const model = response(latest);
    flush(latest, { summary: { ...model.summary, netResult: '0.00', transactionCount: 0 } });
    expect(page.querySelector('app-smart-insights')?.textContent).toContain('No financial insights');
    expect(page.querySelector('app-smart-insights')?.textContent).not.toContain('Recorded net loss');
    http.expectNone(request => request.url === url);

    const auth = TestBed.inject(Auth);
    auth.login({ email: 'analytics@example.test', password: 'synthetic-password' }).subscribe();
    http.expectOne(`${environment.apiUrl}/Account/login`).flush({ token: jwt('replacement') });
    fixture.detectChanges();
    expect(page.querySelector('app-smart-insights')).toBeNull();
    flush(expectPeriod('2025-03-01'));
    auth.logout();
    fixture.detectChanges();
    expect(page.querySelector('app-smart-insights')).toBeNull();
  });

  it('retains the applied period during invalid drafts and accepts exactly 60 affected months', () => {
    flush(expectPeriod('2025-03-01'));
    select('custom');
    for (const [start, end, error] of [
      ['', '2024-02-29', 'Enter a valid start date and end date.'],
      ['2026-02-02', '2026-02-01', 'End date must be on or after start date.'],
      ['2026-02-15', '2026-02-16', 'End date cannot be in the future.'],
      ['2021-02-28', '2026-02-15', 'Select at most 60 calendar months.'],
      ['0001-02-01', '0001-02-28', 'Start date is too early to calculate a comparison period.'],
    ]) {
      custom(start, end);
      expect(page.querySelector('[role="alert"]')?.textContent).toContain(error);
      expect(page.textContent).toContain('01 Mar 2025 – 15 Feb 2026');
      http.expectNone(request => request.url === url);
    }
    custom('2021-03-01', '2026-02-15');
    const req = expectPeriod('2021-03-01');
    expect(page.textContent).not.toContain('9007199254740993.19');
    const normal = response(req);
    flush(req, { comparison: { ...normal.comparison, mode: 'previousEqualDays' } });
    expect(page.textContent).toContain('01 Mar 2021 – 15 Feb 2026');
    expect(page.textContent).toContain('same number of days');
    custom('2024-02-29', '2024-02-29');
    flush(expectPeriod('2024-02-29', '2024-02-29'));
  });

  it('shows neutral net, unavailable amounts and separate empty and quality messages', () => {
    const req = expectPeriod('2025-03-01');
    const normal = response(req);
    const empty = {
      ...normal.summary, totalWins: '0.00', totalLosses: '0.00', netResult: '0.00',
      transactionCount: 0, winCount: 0, lossCount: 0,
      largestIndividualLoss: null, averageMonthlyNetLoss: null,
    };
    flush(req, {
      summary: empty, comparison: { ...normal.comparison, summary: empty },
      dataQuality: { undatedTransactionCountAllTime: 7, excludedInvalidRecordCount: 2, comparisonExcludedInvalidRecordCount: 3 },
    });
    expect(page.textContent).toContain('Net Result');
    expect(page.textContent).toContain('No recorded transactions for this period');
    expect(page.textContent).toContain('No recorded transactions in the previous period');
    expect(page.textContent).toContain('history: 7');
    expect(page.textContent).toContain('selected period: 2');
    expect(page.textContent).toContain('previous period: 3');
    expect([...page.querySelectorAll('.metric dd')].filter(dd => dd.textContent?.trim() === 'Unavailable')).toHaveLength(2);
  });

  it('keeps failures distinct from empty history, with an explicit retry', () => {
    expectPeriod('2025-03-01').flush({}, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(page.textContent).toContain('Unable to load analytics');
    expect(page.textContent).not.toContain('No recorded transactions');
    expect(page.querySelector('app-smart-insights')).toBeNull();
    page.querySelector<HTMLButtonElement>('.panel button')!.click();
    const req = expectPeriod('2025-03-01');
    const normal = response(req);
    flush(req, { summary: { ...normal.summary, netResult: '123.45' } });
    expect(page.textContent).toContain('Net Gain');
    expect(page.textContent).toContain('123.45 EUR');
    expect(page.textContent).not.toContain('Unable to load analytics');
  });

  it('distinguishes a server validation rejection from a retriable failure', () => {
    expectPeriod('2025-03-01').flush({}, { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();
    expect(page.textContent).toContain('This date range was rejected');
    expect(page.textContent).not.toContain('No recorded transactions');
    expect(page.textContent).not.toContain('Retry');
  });

  it('clears private results on session replacement and cancels pending requests on logout', () => {
    flush(expectPeriod('2025-03-01'));
    const auth = TestBed.inject(Auth);
    const replacement = jwt('other');
    auth.login({ email: 'analytics@example.test', password: 'synthetic-password' }).subscribe();
    http.expectOne(`${environment.apiUrl}/Account/login`).flush({ token: replacement });
    fixture.detectChanges();
    expect(page.textContent).not.toContain('9007199254740993.19');
    const fresh = expectPeriod('2025-03-01');
    expect(fresh.request.headers.get('Authorization')).toBe(`Bearer ${replacement}`);
    auth.logout();
    fixture.detectChanges();
    expect(fresh.cancelled).toBe(true);
    expect(page.textContent).not.toContain('Financial summary');
    expect(localStorage.getItem(storageKey)).toBeNull();
  });

  it('uses the centralized session invalidation on a revoked token', () => {
    expectPeriod('2025-03-01').flush({}, { status: 401, statusText: 'Unauthorized' });
    fixture.detectChanges();
    expect(TestBed.inject(Auth).isLoggedIn()).toBe(false);
    expect(page.textContent).not.toContain('No recorded transactions');
    expect(localStorage.getItem(storageKey)).toBeNull();
  });
});

describe('Analytics routing', () => {
  afterEach(() => localStorage.removeItem(storageKey));

  it('guards direct navigation and opens Analytics within the authenticated layout', async () => {
    localStorage.removeItem(storageKey);
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting()],
    });
    const harness = await RouterTestingHarness.create('/analytics');
    const router = TestBed.inject(Router);
    const http = TestBed.inject(HttpTestingController);
    expect(router.url).toBe('/login');
    http.expectNone(request => request.url === url);

    const token = jwt();
    TestBed.inject(Auth).login({ email: 'analytics@example.test', password: 'synthetic-password' }).subscribe();
    http.expectOne(`${environment.apiUrl}/Account/login`).flush({ token });
    await harness.navigateByUrl('/analytics');
    const req = http.expectOne(request => request.url === url);
    req.flush(response(req));
    http.expectOne(`${environment.apiUrl}/account/profile`).flush({ displayName: "Synthetic profile", email: "", emailVerified: false });
    harness.detectChanges();
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toBe('Analytics');
    expect(harness.routeNativeElement?.querySelector('.sidebar a[aria-current="page"]')?.textContent).toContain('Analytics');
    expect(harness.routeNativeElement?.querySelector('.mobile-page')?.textContent).toBe('Analytics');
    http.verify();
  });
});
