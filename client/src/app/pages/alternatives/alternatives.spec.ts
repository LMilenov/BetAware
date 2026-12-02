import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject } from 'rxjs';
import { afterEach, vi } from 'vitest';
import { environment } from '../../../environments/environment';
import { authInterceptor } from '../../interceptors/auth-interceptor';
import { AlternativeResponse, AlternativesCatalogResponse, AlternativesService } from '../../services/alternatives';
import { Auth } from '../../services/auth';
import { Alternatives } from './alternatives';

describe('Alternatives', () => {
  const catalogUrl = `${environment.apiUrl}/alternatives/catalog`;
  const item: AlternativeResponse = {
    id: 21, description: 'An illustrative lesson.', imageUrl: 'https://example.test/lesson.png',
    name: 'API example', category: 'Test', price: 99.95, currency: 'EUR',
    quantity: 1, totalCost: 99.95, remainingAmount: 1134.55, percentageOfLoss: 8.1
  };

  function response(totalLost: number, items: readonly AlternativeResponse[]): AlternativesCatalogResponse {
    return { totalLost, currency: 'EUR', items };
  }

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
    http.expectNone(request => request.url.toLowerCase().includes('/dashboard'));
    return { fixture, http, page: fixture.nativeElement as HTMLElement, catalog, session, invalidateSession };
  }

  afterEach(() => vi.restoreAllMocks());

  it('uses one authenticated catalog response for both the heading and server quantities', () => {
    const { fixture, http, page, catalog } = render();
    expect(catalog.request.headers.get('Authorization')).toBe('Bearer test-token');
    catalog.flush(response(1234.5, [item, { ...item, id: 22, quantity: 3 }]));
    fixture.detectChanges();

    expect(page.querySelector('.summary-copy h2')?.textContent?.trim()).toBe('1,234.50 EUR');
    expect(page.querySelector('.alternative-card h3')?.textContent?.trim()).toBe('API example');
    expect(page.querySelector('.alternative-card .price')?.textContent?.trim()).toBe('99.95 EUR');
    expect(Array.from(page.querySelectorAll('.equivalent-number'), node => node.textContent?.trim()))
      .toEqual(['1', '3']);
    expect(page.querySelector('.description')?.textContent?.trim()).toBe('An illustrative lesson.');
    expect(page.querySelector('.alternative-card img')).toBeNull();
    expect(page.querySelector('.disclaimer')?.textContent).toContain('illustrative examples');
    http.verify();
  });

  it('reuses card elements when records with the same IDs arrive in a different order', () => {
    const results = new Subject<AlternativesCatalogResponse>();
    TestBed.configureTestingModule({
      imports: [Alternatives],
      providers: [provideRouter([]), { provide: AlternativesService, useValue: { getCatalog: () => results } }]
    });
    const fixture = TestBed.createComponent(Alternatives);
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    const second = { ...item, id: 22, quantity: 3 };
    results.next(response(100, [item, second]));
    fixture.detectChanges();
    const before = Array.from(page.querySelectorAll('.alternative-card'));

    results.next(response(110, [{ ...second }, { ...item }]));
    results.complete();
    fixture.detectChanges();
    const after = Array.from(page.querySelectorAll('.alternative-card'));

    expect(before).toHaveLength(2);
    expect(after[0]).toBe(before[1]);
    expect(after[1]).toBe(before[0]);
  });

  it('omits unavailable descriptions and uses the presentation defaults for icons and units', () => {
    const { fixture, http, page, catalog } = render();
    const noMetadata = { ...item, description: null, imageUrl: null };
    catalog.flush(response(10, [noMetadata, { ...noMetadata, id: 22, name: 'Another example', quantity: 2 }]));
    fixture.detectChanges();

    expect(page.querySelector('.description')).toBeNull();
    expect(Array.from(page.querySelectorAll('.alternative-icon svg'), node => node.getAttribute('data-icon')))
      .toEqual(['tag', 'tag']);
    expect(Array.from(page.querySelectorAll('.equivalent-text'), node => node.textContent?.trim()))
      .toEqual(['item could be covered by your recorded losses', 'items could be covered by your recorded losses']);
    http.verify();
  });

  it('uses six named outlines, a category fallback and a generic tag for unknown categories', () => {
    const { fixture, http, page, catalog } = render();
    const names = [
      ['Gym membership', 'Fitness'],
      ['Books and learning', 'Education'],
      ['Dinner with friends', 'Dining'],
      ['  QUALITY HEADPHONES  ', 'Technology'],
      ['Weekend getaway', 'Travel'],
      ['Technology fund', 'Technology'],
      ['Future trip', ' Travel '],
      ['Unknown example', 'Other']
    ];
    catalog.flush(response(100, names.map(([name, category], index) =>
      ({ ...item, id: 700 + index, name, category }))));
    fixture.detectChanges();

    const icons = [...page.querySelectorAll('.alternative-icon[aria-hidden="true"] svg')];
    expect(icons.map(svg => svg.getAttribute('data-icon')))
      .toEqual(['dumbbell', 'book-open', 'utensils', 'headphones', 'plane', 'laptop', 'plane', 'tag']);
    const paths = icons.map(svg => svg.querySelector('path')?.getAttribute('d'));
    expect(paths.every(Boolean)).toBe(true);
    expect(new Set(paths.slice(0, 6)).size).toBe(6);
    expect(icons.every(svg => svg.getAttribute('focusable') === 'false')).toBe(true);
    expect(page.querySelector('.alternative-card img')).toBeNull();
    http.verify();
  });

  it('shows an empty API catalog without static fallback and keeps the losses heading', () => {
    const { fixture, http, page, catalog } = render();
    catalog.flush(response(52.75, []));
    fixture.detectChanges();

    expect(page.querySelector('.summary-copy h2')?.textContent?.trim()).toBe('52.75 EUR');
    expect(page.querySelector('.empty-message')?.textContent).toContain('No alternatives');
    expect(page.querySelector('.alternative-card')).toBeNull();
    expect(page.textContent).not.toContain('You have no recorded losses.');
    http.verify();
  });

  it('shows zero recorded losses while keeping available catalog cards visible', () => {
    const { fixture, http, page, catalog } = render();
    catalog.flush(response(0, [{ ...item, quantity: 0 }]));
    fixture.detectChanges();

    expect(page.querySelector('.summary-copy h2')?.textContent?.trim()).toBe('0.00 EUR');
    expect(page.textContent).toContain('You have no recorded losses.');
    expect(page.querySelector('.equivalent-number')?.textContent?.trim()).toBe('0');
    expect(page.querySelector('.empty-message')).toBeNull();
    http.verify();
  });

  it('shows loading until the catalog response arrives', () => {
    const { fixture, http, page, catalog } = render();

    expect(page.querySelector('.loading')?.textContent).toContain('Loading your financial overview');
    expect(page.querySelector('.summary-panel')).toBeNull();
    catalog.flush(response(99.95, [item]));
    fixture.detectChanges();
    expect(page.querySelector('.loading')).toBeNull();
    expect(page.querySelector('.summary-panel')).not.toBeNull();
    http.verify();
  });

  it('cancels the pending catalog request when navigating away', () => {
    const { fixture, catalog, http } = render();
    fixture.destroy();
    expect(catalog.cancelled).toBe(true);
    http.verify();
  });

  it('explains an unrepresentable loss total without exposing server details', () => {
    const { fixture, catalog, page } = render();
    catalog.flush({ detail: 'internal detail' }, { status: 422, statusText: 'Unprocessable Entity' });
    fixture.detectChanges();
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('exceed the supported calculation range');
    expect(page.textContent).not.toContain('internal detail');
  });

  it('lets the existing interceptor invalidate the current session on HTTP 401', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { fixture, http, page, catalog, session, invalidateSession } = render();
    catalog.flush({}, { status: 401, statusText: 'Unauthorized' });
    fixture.detectChanges();

    expect(invalidateSession).toHaveBeenCalledExactlyOnceWith(session);
    expect(page.querySelector('[role="alert"]')?.textContent?.trim()).toBe('Please log in to view your alternatives.');
    expect(page.querySelector('.loading')).toBeNull();
    http.verify();
  });

  it.each(['network', 'server'] as const)('shows a %s error without fallback cards', (failure) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { fixture, http, page, catalog, invalidateSession } = render();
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
  it('uses the exact server presentation and flags positive sub-cent prices', () => {
    const { fixture, http, page, catalog } = render();
    catalog.flush({
      totalLost: 9007199254740993.01,
      totalLostDisplay: '9,007,199,254,740,993.01',
      currency: 'EUR',
      items: [
        { ...item, price: 9007199254740993.01, presentation: {
          price: '9,007,199,254,740,993.01', totalCost: '9,007,199,254,740,993.01',
          remainingAmount: '0.00', priceBelowOneCent: false
        } },
        { ...item, id: 22, price: 0.004, presentation: {
          price: '0.00', totalCost: '0.00', remainingAmount: '0.01', priceBelowOneCent: true
        } }
      ]
    });
    fixture.detectChanges();
    expect(page.querySelector('.summary-copy h2')?.textContent?.trim()).toBe('9,007,199,254,740,993.01 EUR');
    expect([...page.querySelectorAll('.price')].map(price => price.textContent?.trim()))
      .toEqual(['9,007,199,254,740,993.01 EUR', 'Less than 0.01 EUR']);
    http.verify();
  });
});
