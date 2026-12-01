import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, vi } from 'vitest';
import { environment } from '../../../environments/environment';
import { authInterceptor } from '../../interceptors/auth-interceptor';
import { AlternativeResponse } from '../../services/alternatives';
import { Auth } from '../../services/auth';
import { Alternatives } from './alternatives';

describe('Alternatives', () => {
  const catalogUrl = `${environment.apiUrl}/alternatives`;
  const dashboardUrl = `${environment.apiUrl}/Dashboard?years=1`;
  const item: AlternativeResponse = {
    name: 'API example', category: 'Test', price: 99.95, currency: 'EUR',
    quantity: 1, totalCost: 99.95, remainingAmount: 1134.55, percentageOfLoss: 8.1
  };

  function render() {
    const session = { token: 'test-token' };
    const invalidateSession = vi.fn();
    TestBed.configureTestingModule({
      imports: [Alternatives],
      providers: [
        provideRouter([]), provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(),
        { provide: Auth, useValue: { getRequestSession: () => session, invalidateSession } }
      ]
    });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Alternatives);
    fixture.detectChanges();
    const catalog = http.expectOne({ method: 'GET', url: catalogUrl });
    const dashboard = http.expectOne({ method: 'GET', url: dashboardUrl });
    return { fixture, http, page: fixture.nativeElement as HTMLElement, catalog, dashboard, session, invalidateSession };
  }

  afterEach(() => vi.restoreAllMocks());

  it('uses the authenticated API response as supplied and Dashboard only for the heading', () => {
    const { fixture, http, page, catalog, dashboard } = render();
    expect(catalog.request.headers.get('Authorization')).toBe('Bearer test-token');
    catalog.flush([item, { ...item, quantity: 3 }]);
    dashboard.flush({ totalLost: 1234.5 });
    fixture.detectChanges();

    expect(page.querySelector('.summary-copy h2')?.textContent?.trim()).toBe('1,234.50 EUR');
    expect(page.querySelector('.alternative-card h3')?.textContent?.trim()).toBe('API example');
    expect(page.querySelector('.alternative-card .price')?.textContent?.trim()).toBe('99.95 EUR');
    expect(Array.from(page.querySelectorAll('.equivalent-number'), node => node.textContent?.trim()))
      .toEqual(['1', '3']);
    expect(page.querySelector('.disclaimer')?.textContent).toContain('illustrative examples');
    http.verify();
  });

  it('omits unavailable descriptions and uses the presentation defaults for icons and units', () => {
    const { fixture, http, page, catalog, dashboard } = render();
    catalog.flush([item, { ...item, name: 'Another example', quantity: 2 }]);
    dashboard.flush({ totalLost: 10 });
    fixture.detectChanges();

    expect(page.querySelector('.description')).toBeNull();
    expect(Array.from(page.querySelectorAll('.alternative-icon'), node => node.textContent?.trim()))
      .toEqual(['◇', '◇']);
    expect(Array.from(page.querySelectorAll('.equivalent-text'), node => node.textContent?.trim()))
      .toEqual(['item could be covered by your recorded losses', 'items could be covered by your recorded losses']);
    http.verify();
  });

  it('shows an empty API catalog without static fallback and keeps the losses heading', () => {
    const { fixture, http, page, catalog, dashboard } = render();
    catalog.flush([]);
    dashboard.flush({ totalLost: 52.75 });
    fixture.detectChanges();

    expect(page.querySelector('.summary-copy h2')?.textContent?.trim()).toBe('52.75 EUR');
    expect(page.querySelector('.empty-message')?.textContent).toContain('No alternatives');
    expect(page.querySelector('.alternative-card')).toBeNull();
    expect(page.textContent).not.toContain('You have no recorded losses.');
    http.verify();
  });

  it('shows zero recorded losses while keeping available catalog cards visible', () => {
    const { fixture, http, page, catalog, dashboard } = render();
    catalog.flush([{ ...item, quantity: 0 }]);
    dashboard.flush({ totalLost: 0 });
    fixture.detectChanges();

    expect(page.querySelector('.summary-copy h2')?.textContent?.trim()).toBe('0.00 EUR');
    expect(page.textContent).toContain('You have no recorded losses.');
    expect(page.querySelector('.equivalent-number')?.textContent?.trim()).toBe('0');
    expect(page.querySelector('.empty-message')).toBeNull();
    http.verify();
  });

  it('shows loading until both responses arrive', () => {
    const { fixture, http, page, catalog, dashboard } = render();

    expect(page.querySelector('.loading')?.textContent).toContain('Loading your financial overview');
    expect(page.querySelector('.summary-panel')).toBeNull();
    catalog.flush([item]);
    fixture.detectChanges();
    expect(page.querySelector('.loading')).not.toBeNull();

    dashboard.flush({ totalLost: 99.95 });
    fixture.detectChanges();
    expect(page.querySelector('.loading')).toBeNull();
    expect(page.querySelector('.summary-panel')).not.toBeNull();
    http.verify();
  });

  it('lets the existing interceptor invalidate the current session on HTTP 401', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { fixture, http, page, catalog, dashboard, session, invalidateSession } = render();
    catalog.flush({}, { status: 401, statusText: 'Unauthorized' });
    fixture.detectChanges();

    expect(invalidateSession).toHaveBeenCalledExactlyOnceWith(session);
    expect(page.querySelector('[role="alert"]')?.textContent?.trim()).toBe('Please log in to view your alternatives.');
    expect(page.querySelector('.loading')).toBeNull();
    expect(dashboard.cancelled).toBe(true);
    http.verify();
  });

  it.each(['network', 'server'] as const)('shows a %s error without fallback cards', (failure) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { fixture, http, page, catalog, dashboard, invalidateSession } = render();
    dashboard.flush({ totalLost: 100 });
    if (failure === 'network') {
      catalog.error(new ProgressEvent('error'));
    } else {
      catalog.flush({}, { status: 500, statusText: 'Server Error' });
    }
    fixture.detectChanges();

    expect(page.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'Unable to load your financial data. Please try again.'
    );
    expect(page.querySelector('.loading')).toBeNull();
    expect(page.querySelector('.alternative-card')).toBeNull();
    expect(invalidateSession).not.toHaveBeenCalled();
    http.verify();
  });
});
