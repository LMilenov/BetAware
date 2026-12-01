import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, vi } from 'vitest';
import { Dashboard } from '../../services/dashboard';
import { Alternatives } from './alternatives';
import { AlternativesCatalog } from './alternatives-catalog.model';
import { LocalAlternativesCatalog } from './local-alternatives-catalog';

describe('Alternatives', () => {
  afterEach(() => vi.restoreAllMocks());

  function render(catalog: Observable<AlternativesCatalog>) {
    const load = vi.fn(() => catalog);
    TestBed.configureTestingModule({
      imports: [Alternatives],
      providers: [provideRouter([]), { provide: LocalAlternativesCatalog, useValue: { load } }]
    });
    const fixture = TestBed.createComponent(Alternatives);
    fixture.detectChanges();
    return { fixture, load, page: fixture.nativeElement as HTMLElement };
  }

  it('renders supplied catalog data and quantities as provided', () => {
    const { load, page } = render(of({
      totalLost: 1234.5,
      items: [{
        id: 8, title: 'Photography course', price: 99.95, quantity: 1,
        description: 'Learn photography.', icon: '📷', unit: 'course'
      }]
    }));

    expect(load).toHaveBeenCalledTimes(1);
    expect(page.querySelector('.summary-copy h2')?.textContent?.trim()).toBe('1,234.50 EUR');
    expect(page.querySelector('.alternative-card h3')?.textContent?.trim()).toBe('Photography course');
    expect(page.querySelector('.alternative-card .price')?.textContent?.trim()).toBe('99.95 EUR');
    expect(page.querySelector('.equivalent-number')?.textContent?.trim()).toBe('1');
    expect(page.querySelector('.equivalent-text')?.textContent?.trim()).toBe(
      'course could be covered by your recorded losses'
    );
    expect(page.querySelector('.disclaimer')?.textContent).toContain('illustrative examples');
  });

  it('omits empty descriptions and supplies a neutral icon and a generic unit', () => {
    const { page } = render(of({
      totalLost: 10,
      items: [
        { id: 1, title: 'Example one', price: 3, quantity: 2 },
        { id: 2, title: 'Example two', price: 6, quantity: 1, description: '  ', icon: null, unit: '' }
      ]
    }));

    expect(page.querySelector('.description')).toBeNull();
    expect(Array.from(page.querySelectorAll('.alternative-icon'), icon => icon.textContent?.trim()))
      .toEqual(['◇', '◇']);
    expect(Array.from(page.querySelectorAll('.equivalent-text'), text => text.textContent?.trim()))
      .toEqual(['items could be covered by your recorded losses', 'item could be covered by your recorded losses']);
  });

  it('shows an empty catalog while still displaying recorded losses', () => {
    const { page } = render(of({ totalLost: 52.75, items: [] }));

    expect(page.querySelector('.summary-copy h2')?.textContent?.trim()).toBe('52.75 EUR');
    expect(page.querySelector('.empty-message')?.textContent).toContain('No alternatives');
    expect(page.querySelector('.alternative-card')).toBeNull();
    expect(page.textContent).not.toContain('You have no recorded losses.');
  });

  it('shows zero recorded losses while keeping available catalog cards visible', () => {
    const { page } = render(of({
      totalLost: 0,
      items: [{ id: 1, title: 'Example', price: 20, quantity: 0 }]
    }));

    expect(page.querySelector('.summary-copy h2')?.textContent?.trim()).toBe('0.00 EUR');
    expect(page.textContent).toContain('You have no recorded losses.');
    expect(page.querySelector('.equivalent-number')?.textContent?.trim()).toBe('0');
    expect(page.querySelector('.empty-message')).toBeNull();
  });

  it('shows loading until the catalog arrives', () => {
    const catalog = new Subject<AlternativesCatalog>();
    const { fixture, page } = render(catalog);

    expect(page.querySelector('.loading')?.textContent).toContain('Loading your financial overview');
    expect(page.querySelector('.summary-panel')).toBeNull();

    catalog.next({ totalLost: 10, items: [] });
    catalog.complete();
    fixture.detectChanges();

    expect(page.querySelector('.loading')).toBeNull();
    expect(page.querySelector('.summary-panel')).not.toBeNull();
  });

  it.each([
    [401, 'Please log in to view your alternatives.'],
    [500, 'Unable to load your financial data. Please try again.']
  ])('preserves the error state for HTTP %s', (status, message) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { page } = render(throwError(() => new HttpErrorResponse({ status })));

    expect(page.querySelector('[role="alert"]')?.textContent?.trim()).toBe(message);
    expect(page.querySelector('.loading')).toBeNull();
    expect(page.querySelector('.summary-panel')).toBeNull();
  });

  it('preserves all six examples and their quantities through the temporary Dashboard adapter', () => {
    const getDashboard = vi.fn(() => of({ totalLost: 1234.5, currency: 'EUR' }));
    TestBed.configureTestingModule({
      imports: [Alternatives],
      providers: [provideRouter([]), { provide: Dashboard, useValue: { getDashboard } }]
    });
    const fixture = TestBed.createComponent(Alternatives);
    fixture.detectChanges();

    const page = fixture.nativeElement as HTMLElement;
    const columns = ['h3', '.price', '.description', '.alternative-icon', '.equivalent-number', '.equivalent-text'];
    const examples = Array.from(page.querySelectorAll('.alternative-card'), card =>
      columns.map(selector => card.querySelector(selector)?.textContent?.trim())
    );
    expect(getDashboard).toHaveBeenCalledExactlyOnceWith(1);
    expect(examples).toEqual([
      ['Gym membership', '35.00 EUR', 'Invest in your fitness and wellbeing.', '🏋️', '35',
        'months could be covered by your recorded losses'],
      ['Books and learning', '20.00 EUR', 'Build new skills and knowledge.', '📚', '61',
        'books could be covered by your recorded losses'],
      ['Dinner with friends', '50.00 EUR', 'Create memories with people you care about.', '🍽️', '24',
        'dinners could be covered by your recorded losses'],
      ['Quality headphones', '120.00 EUR', 'Upgrade your everyday listening experience.', '🎧', '10',
        'pairs could be covered by your recorded losses'],
      ['Weekend getaway', '250.00 EUR', 'Spend time exploring somewhere new.', '🧳', '4',
        'trips could be covered by your recorded losses'],
      ['Technology fund', '800.00 EUR', 'Put money aside for your next computer.', '💻', '1',
        'fund could be covered by your recorded losses']
    ]);
  });
});
