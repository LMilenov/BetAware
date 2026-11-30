import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { Dashboard, InvestmentPotential } from '../../services/dashboard';
import { Investments } from './investments';

describe('Investments', () => {
  function scenario(overrides: Partial<InvestmentPotential> = {}): InvestmentPotential {
    return {
      investmentScenarioId: 1,
      investmentName: 'Emergency Savings',
      totalLosses: 5,
      investableAmount: 5,
      minimumAmount: 10,
      investmentIncrement: null,
      amountRequiredToReachMinimum: 5,
      possibleUnits: 0,
      investedAmount: 0,
      uninvestedAmount: 5,
      estimatedProfit: 0,
      estimatedValue: 0,
      years: 1,
      annualReturnRate: 0,
      currency: 'EUR',
      ...overrides,
    };
  }

  function render(item: InvestmentPotential): HTMLElement {
    TestBed.configureTestingModule({
      imports: [Investments],
      providers: [
        provideRouter([]),
        { provide: Dashboard, useValue: {
          getDashboard: () => of({ totalLost: item.totalLosses, investmentPotential: [item] }),
        } },
      ],
    });
    const fixture = TestBed.createComponent(Investments);
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('.investment-card');
  }

  it('shows the minimum and exact shortfall for a positive below-minimum budget', () => {
    const card = render(scenario({
      totalLosses: 9.99, investableAmount: 9.99, uninvestedAmount: 9.99, amountRequiredToReachMinimum: 0.01,
    }));
    expect(card.textContent).toContain('Minimum to start');
    expect(card.textContent).toContain('10.00 €');
    expect(card.textContent).toContain('below the minimum');
    expect(card.textContent).toContain('Shortfall: 0.01 €');
    expect(card.textContent).not.toContain('no recorded losses');
    expect(card.textContent).not.toContain('Illustrative investment increment');
  });

  it('distinguishes a zero budget and still shows the exact shortfall', () => {
    const card = render(scenario({
      totalLosses: 0, investableAmount: 0, uninvestedAmount: 0, amountRequiredToReachMinimum: 10,
    }));
    expect(card.textContent).toContain('no recorded losses');
    expect(card.textContent).toContain('Shortfall: 10.00 €');
  });

  it('shows the hypothetical increment and explains the unallocated remainder', () => {
    const card = render(scenario({
      investmentName: 'Global ETF', totalLosses: 37, investableAmount: 37, minimumAmount: 25,
      investmentIncrement: 25, amountRequiredToReachMinimum: 0, possibleUnits: 1, investedAmount: 25,
      uninvestedAmount: 12, estimatedProfit: 1.5, estimatedValue: 26.5, annualReturnRate: 6,
    }));
    const rows = Array.from(card.querySelectorAll('.metric-row')).map(row =>
      Array.from(row.children).map(child => child.textContent?.trim().replace(/\s+/g, ' ')).join(' '));
    expect(rows).toContain('Illustrative investment increment 25.00 €');
    expect(rows).toContain('Amount not invested 12.00 €');
    expect(card.textContent).toContain('this illustration uses whole units');
    expect(card.textContent).not.toContain('Shortfall');
    expect(card.textContent).toContain('Illustrative estimate, not a guaranteed return.');
  });

  it('explains zero estimated profit after allocating the full savings budget', () => {
    const card = render(scenario({
      totalLosses: 37.45, investableAmount: 37.45, amountRequiredToReachMinimum: 0,
      investedAmount: 37.45, uninvestedAmount: 0, estimatedValue: 37.45,
    }));
    const rows = Array.from(card.querySelectorAll('.metric-row')).map(row =>
      Array.from(row.children).map(child => child.textContent?.trim().replace(/\s+/g, ' ')).join(' '));
    expect(rows).toContain('Potential investment 37.45 €');
    expect(rows).toContain('Estimated profit 0.00 €');
    expect(card.textContent).toContain('assumes 0% annual return');
    expect(card.textContent).not.toContain('Shortfall');
    expect(card.textContent).not.toContain('Illustrative investment increment');
  });
});
