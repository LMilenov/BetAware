import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { InvestmentPotential, InvestmentProjectionPresentation } from '../../services/dashboard';
import { Investments } from './investments';

describe('Investments', () => {
  const horizons = [1, 5, 10, 25, 50];
  function presentation(overrides: Partial<InvestmentProjectionPresentation> = {}): InvestmentProjectionPresentation {
    return {
      budget: '5.00',
      minimumAmount: '10.00',
      investmentIncrement: null,
      amountRequiredToReachMinimum: '5.00',
      investedAmount: '0.00',
      uninvestedAmount: '5.00',
      estimatedProfit: '0.00',
      estimatedValue: '0.00',
      ...overrides,
    };
  }

  function scenario(overrides: Partial<InvestmentPotential> = {}): InvestmentPotential {
    return {
      investmentScenarioId: 1,
      investmentName: 'Emergency Savings',
      isAvailable: true,
      presentation: presentation(),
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
      budgetCurrency: 'EUR',
      ...overrides,
    };
  }

  function setup() {
    TestBed.configureTestingModule({
      imports: [Investments],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Investments);
    fixture.detectChanges();
    const request = http.expectOne(req => req.method === 'GET' && req.url.endsWith('/investments/horizons'));
    expect(request.request.params.keys()).toEqual([]);
    return { fixture, http, request };
  }

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  function render(item: InvestmentPotential, undatedTransactions = 0): HTMLElement {
    const { fixture, request } = setup();
    request.flush({
      budget: item.currency === 'EUR' ? item.presentation?.budget ?? '0.00' : '5.00',
      currency: 'EUR', undatedTransactions, horizons,
      scenarios: [{ id: item.investmentScenarioId, name: item.investmentName, projections: [item] }],
    });
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('.investment-card');
  }

  it('loads one investment snapshot without Dashboard date filters', () => {
    const card = render(scenario(), 2);
    const summary = card.closest('main')?.querySelector('.summary-copy');
    expect(summary?.textContent).toContain('All-time recorded losses');
    expect(summary?.textContent).toContain('Dashboard date filters exclude them.');
  });

  it('changes the projections independently by ID with no additional requests', () => {
    const { fixture, http, request } = setup();
    expect(fixture.nativeElement.textContent).toContain('Loading investment scenarios');
    const names = ['Emergency Savings', 'Savings Account', 'Government Bonds', 'Global ETF',
      'S&P 500', 'Gold', 'NASDAQ-100', 'Real Estate ETF (REIT)'];
    request.flush({
      budget: '1,000.00', currency: 'EUR', undatedTransactions: 0, horizons,
      scenarios: names.map((name, index) => ({
        id: 100 - index, name, description: 'Risk information', risk: null,
        projections: horizons.map(years => scenario({
          investmentScenarioId: 100 - index, investmentName: name, years,
          presentation: presentation({ estimatedValue: years === 50 ? '9,007,199,254,740,993.01' : years + '.00' })
        })),
      })),
    });
    fixture.detectChanges();
    const cards: HTMLElement[] = Array.from(fixture.nativeElement.querySelectorAll('.investment-card'));
    expect(cards.map(card => card.querySelector('h3')?.textContent)).toEqual(names);
    const selects = cards.map(card => card.querySelector('select')!);
    expect(selects.map(select => select.value)).toEqual(names.map(() => '1'));
    expect(Array.from(selects[4].options, option => option.value)).toEqual(horizons.map(String));
    expect(selects[4].getAttribute('aria-label')).toBe('Investment period for S&P 500');
    expect(new Set(cards.slice(4).map(card => card.querySelector('svg path')?.getAttribute('d'))).size).toBe(4);
    for (const [index, years] of [[4, '25'], [5, '10'], [6, '50'], [4, '5'], [5, '5'], [4, '25']] as const) {
      selects[index].value = years;
      selects[index].dispatchEvent(new Event('change'));
    }
    fixture.detectChanges();
    expect(selects.map(select => select.value)).toEqual(['1', '1', '1', '1', '25', '5', '50', '1']);
    expect(cards[4].querySelector('.primary-metric')?.textContent).toContain('25.00 EUR');
    expect(cards[6].querySelector('.primary-metric')?.textContent).toContain('9,007,199,254,740,993.01 EUR');
    expect(fixture.nativeElement.textContent).toContain('does not constitute financial advice');
    http.expectNone(() => true);
  });

  it('shows a safe error when the endpoint fails', () => {
    const { fixture, request } = setup();
    request.flush({ message: 'internal detail' }, { status: 500, statusText: 'Failure' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role=alert]').textContent).toContain('Unable to load investment data');
    expect(fixture.nativeElement.textContent).not.toContain('internal detail');
  });

  it('shows the minimum and exact shortfall for a positive below-minimum budget', () => {
    const card = render(scenario({
      totalLosses: 9.99, investableAmount: 9.99, uninvestedAmount: 9.99, amountRequiredToReachMinimum: 0.01,
      presentation: presentation({ budget: '9.99', uninvestedAmount: '9.99', amountRequiredToReachMinimum: '0.01' }),
    }));
    expect(card.textContent).toContain('Minimum to start');
    expect(card.textContent).toContain('10.00 EUR');
    expect(card.textContent).toContain('below the minimum');
    expect(card.textContent).toContain('Shortfall: 0.01 EUR');
    expect(card.textContent).not.toContain('no recorded losses');
    expect(card.textContent).not.toContain('Illustrative investment increment');
  });

  it('distinguishes a zero budget and still shows the exact shortfall', () => {
    const card = render(scenario({
      totalLosses: 0, investableAmount: 0, uninvestedAmount: 0, amountRequiredToReachMinimum: 10,
      presentation: presentation({ budget: '0.00', uninvestedAmount: '0.00', amountRequiredToReachMinimum: '10.00' }),
    }));
    expect(card.textContent).toContain('no recorded losses');
    expect(card.textContent).toContain('Shortfall: 10.00 EUR');
  });

  it('shows the hypothetical increment and explains the unallocated remainder', () => {
    const card = render(scenario({
      investmentName: 'Global ETF', totalLosses: 37, investableAmount: 37, minimumAmount: 25,
      investmentIncrement: 25, amountRequiredToReachMinimum: 0, possibleUnits: 1, investedAmount: 25,
      uninvestedAmount: 12, estimatedProfit: 1.5, estimatedValue: 26.5, annualReturnRate: 6,
      presentation: presentation({
        budget: '37.00', minimumAmount: '25.00', investmentIncrement: '25.00',
        amountRequiredToReachMinimum: '0.00', investedAmount: '25.00', uninvestedAmount: '12.00',
        estimatedProfit: '1.50', estimatedValue: '26.50',
      }),
    }));
    const rows = Array.from(card.querySelectorAll('.metric-row')).map(row =>
      Array.from(row.children).map(child => child.textContent?.trim().replace(/\s+/g, ' ')).join(' '));
    expect(rows).toContain('Illustrative investment increment 25.00 EUR');
    expect(rows).toContain('Amount not invested 12.00 EUR');
    expect(card.textContent).toContain('this illustration uses whole units');
    expect(card.textContent).not.toContain('Shortfall');
    expect(card.textContent).toContain('Illustrative estimate, not a guaranteed return.');
  });

  it('explains zero estimated profit after allocating the full savings budget', () => {
    const card = render(scenario({
      totalLosses: 37.45, investableAmount: 37.45, amountRequiredToReachMinimum: 0,
      investedAmount: 37.45, uninvestedAmount: 0, estimatedValue: 37.45,
      presentation: presentation({
        budget: '37.45', amountRequiredToReachMinimum: '0.00', investedAmount: '37.45',
        uninvestedAmount: '0.00', estimatedValue: '37.45',
      }),
    }));
    const rows = Array.from(card.querySelectorAll('.metric-row')).map(row =>
      Array.from(row.children).map(child => child.textContent?.trim().replace(/\s+/g, ' ')).join(' '));
    expect(rows).toContain('Potential investment 37.45 EUR');
    expect(rows).toContain('Estimated profit 0.00 EUR');
    expect(card.textContent).toContain('assumes 0% annual return');
    expect(card.textContent).not.toContain('Shortfall');
    expect(card.textContent).not.toContain('Illustrative investment increment');
  });

  it('displays the exact server presentation of principal, future value and a negative profit', () => {
    const card = render(scenario({
      investmentName: 'Declining scenario', totalLosses: 53, investableAmount: 53,
      investedAmount: 53, uninvestedAmount: 0, amountRequiredToReachMinimum: 0,
      annualReturnRate: -1.5, estimatedProfit: -0.795, estimatedValue: 52.205,
      presentation: presentation({
        budget: '53.00', investedAmount: '53.00', estimatedValue: '52.21', estimatedProfit: '-0.79',
        uninvestedAmount: '0.00', amountRequiredToReachMinimum: '0.00',
      }),
    }));

    expect(card.querySelector('.primary-metric strong')?.textContent?.trim().replace(/\s+/g, ' '))
      .toBe('52.21 EUR');
    const amounts = Array.from(card.querySelectorAll('.metric-row strong')).map(row =>
      row.textContent?.trim().replace(/\s+/g, ' '));
    expect(amounts).toContain('53.00 EUR');
    expect(amounts).toContain('-0.79 EUR');
    expect(card.querySelector('.metric-row .positive')).toBeNull();
  });

  it('distinguishes an unavailable projection from an available zero budget', () => {
    const card = render(scenario({
      isAvailable: false, presentation: null, totalLosses: 0, investableAmount: 0, uninvestedAmount: 0,
    }));

    expect(card.textContent).toContain('This illustrative projection is currently unavailable.');
    expect(card.textContent).not.toContain('no recorded losses');
    expect(card.querySelector('.primary-metric')).toBeNull();
  });

  it('does not label unsupported scenario values as EUR even if presentation data is present', () => {
    const card = render(scenario({
      currency: 'USD', presentation: presentation({ budget: '999.25', estimatedValue: '999.25' }),
    }));
    expect(card.textContent).toContain('This illustrative projection is currently unavailable.');
    expect(card.querySelector('.primary-metric')).toBeNull();
    expect(card.closest('main')?.querySelector('.summary-copy h2')?.textContent).toContain('5.00 EUR');
    expect(card.closest('main')?.textContent).not.toContain('999.25 EUR');
  });

  it('keeps grouping and exact cents on server-formatted amounts beyond number precision', () => {
    const card = render(scenario({
      presentation: presentation({ estimatedValue: '9,007,199,254,740,993.01' }),
    }));
    expect(card.querySelector('.primary-metric strong')?.textContent?.trim())
      .toBe('9,007,199,254,740,993.01 EUR');
  });
});
