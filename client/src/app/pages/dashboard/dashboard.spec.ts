import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { environment } from '../../../environments/environment';
import { DashboardData } from '../../services/dashboard';
import { Dashboard } from './dashboard';

describe('Dashboard', () => {
  const apiUrl = `${environment.apiUrl}/Dashboard`;
  let fixture: ComponentFixture<Dashboard>;
  let http: HttpTestingController;
  let page: HTMLElement;

  function data(overrides: Partial<DashboardData> = {}): DashboardData {
    return {
      currency: 'EUR', totalTransactions: 0, undatedTransactions: 0, totalWon: 0, totalLost: 0, netResult: 0,
      winCount: 0, lossCount: 0, winRate: 0, averageWin: 0, averageLoss: 0,
      biggestWin: 0, biggestLoss: 0, monthlyStatistics: [], categoryStatistics: [],
      investmentPotential: [],
      ...overrides
    };
  }

  function expectPeriod(startDate: string) {
    const request = http.expectOne(req => req.method === 'GET' && req.url === apiUrl);
    expect(request.request.params.keys()).toEqual(['years', 'startDate', 'endDate']);
    expect(request.request.params.get('years')).toBe('1');
    expect(request.request.params.get('startDate')).toBe(startDate);
    expect(request.request.params.get('endDate')).toBe('2026-02-15');
    return request;
  }

  function selectPeriod(months: number): void {
    const select = page.querySelector('select')!;
    select.value = String(months);
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 1, 15, 12));
    TestBed.configureTestingModule({
      imports: [Dashboard],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()]
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Dashboard);
    page = fixture.nativeElement;
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.useRealTimers();
    http.verify();
  });

  it('uses one request for each of the 12, 6 and 3 month periods', () => {
    expect(page.querySelector('select')?.value).toBe('12');
    expectPeriod('2025-03-01').flush(data());
    selectPeriod(6);
    expectPeriod('2025-09-01').flush(data());
    selectPeriod(3);
    expectPeriod('2025-12-01').flush(data());
    const link = page.querySelector('[routerLink="/investments"]');
    expect(link?.textContent).toContain('all-time losses');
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
});
