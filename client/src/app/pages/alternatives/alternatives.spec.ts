import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { Dashboard } from '../../services/dashboard';
import { Alternatives } from './alternatives';

describe('Alternatives', () => {
  it('displays the EUR budget and static prices while continuing to use only Dashboard data', () => {
    const getDashboard = vi.fn(() => of({ totalLost: 1234.5, currency: 'EUR' }));
    TestBed.configureTestingModule({
      imports: [Alternatives],
      providers: [provideRouter([]), { provide: Dashboard, useValue: { getDashboard } }]
    });
    const fixture = TestBed.createComponent(Alternatives);
    fixture.detectChanges();

    const page: HTMLElement = fixture.nativeElement;
    expect(getDashboard).toHaveBeenCalledExactlyOnceWith(1);
    expect(page.querySelector('.summary-copy h2')?.textContent?.trim()).toBe('1,234.50 EUR');
    expect(page.querySelector('.alternative-card .price')?.textContent?.trim()).toBe('35.00 EUR');
    expect(page.querySelector('.alternative-card .equivalent-number')?.textContent?.trim()).toBe('35');
  });
});
