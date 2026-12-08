import { TestBed } from '@angular/core/testing';
import type { AnalyticsMonth, AnalyticsYear } from '../../../services/analytics';
import { AnalyticsChart } from './analytics-chart';

function month(year: number, number: number, netResult: string, count = 2, isPartial = false): AnalyticsMonth {
  const monthDigits = String(number).padStart(2, '0');
  return {
    year, month: number, startDate: `${year}-${monthDigits}-01`, endDate: `${year}-${monthDigits}-28`, isPartial,
    totals: {
      totalWins: count ? '45.07' : '0.00', totalLosses: count ? '35.08' : '0.00',
      netResult, transactionCount: count, winCount: count ? 1 : 0, lossCount: count ? 1 : 0,
    },
  };
}

function render(periods: AnalyticsYear[], mode: 'grouped' | 'net' = 'grouped') {
  const fixture = TestBed.createComponent(AnalyticsChart);
  fixture.componentRef.setInput('chartId', 'test-chart');
  fixture.componentRef.setInput('heading', 'Test financial chart');
  fixture.componentRef.setInput('mode', mode);
  fixture.componentRef.setInput('periods', periods);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

function checkGeometry(root: HTMLElement) {
  const attributes = ['x', 'y', 'x1', 'x2', 'y1', 'y2', 'cx', 'cy', 'width', 'height'];
  for (const element of root.querySelectorAll('svg *')) {
    for (const attribute of attributes) {
      const value = element.getAttribute(attribute);
      if (value !== null) expect(Number.isFinite(Number(value))).toBe(true);
    }
    if (element.tagName === 'rect') expect(Number(element.getAttribute('height'))).toBeGreaterThanOrEqual(0);
  }
  expect(root.innerHTML).not.toMatch(/NaN|Infinity/);
}

describe('Analytics chart', () => {
  it('renders grouped monthly values with differently patterned bars and an exact semantic table', () => {
    const root = render([month(2025, 12, '9.99'), month(2026, 1, '-8.21', 3, true)]);
    expect(root.querySelectorAll('rect.wins-bar')).toHaveLength(2);
    expect(root.querySelectorAll('rect.losses-bar[fill="url(#test-chart-stripe)"]')).toHaveLength(2);
    expect(root.querySelectorAll('svg pattern')).toHaveLength(1);
    expect([...root.querySelectorAll('.period-label')].map(e => e.textContent?.trim())).toEqual(['Dec 2025', 'Jan 2026*']);
    expect(root.querySelector('svg')?.getAttribute('aria-describedby')).toBe('test-chart-description');
    expect(root.querySelector('ul[aria-label="Chart legend"]')?.textContent).toContain('Partial calendar period');
    expect(root.querySelector('caption')?.textContent).toContain('exact values in EUR');
    expect(root.querySelectorAll('thead th[scope="col"]')).toHaveLength(7);
    expect([...root.querySelectorAll('tbody th[scope="row"]')].map(e => e.textContent)).toEqual(['Dec 2025', 'Jan 2026']);
    expect(root.querySelector('tbody')?.textContent).toContain('45.07 EUR');
    expect(root.querySelector('tbody')?.textContent).toContain('-8.21 EUR');
    expect(root.querySelector('tbody')?.textContent).toContain('Partial');
    checkGeometry(root);
  });

  it('crosses zero, shows a recorded neutral point and breaks the line at empty periods', () => {
    const root = render([month(2026, 1, '12.30'), month(2026, 2, '-6.20'), month(2026, 3, '0.00', 0),
      month(2026, 4, '0.00'), month(2026, 5, '2.25', 2, true)], 'net');
    const zero = Number(root.querySelector('.zero-line')?.getAttribute('y1'));
    const points = [...root.querySelectorAll('.net-point')].map(element => Number(element.getAttribute('cy')));
    expect(points[0]).toBeLessThan(zero);
    expect(points[1]).toBeGreaterThan(zero);
    expect(points[2]).toBe(zero);
    expect(points[3]).toBeLessThan(zero);
    expect(root.querySelectorAll('.trend-segment')).toHaveLength(2);
    expect(root.querySelectorAll('.empty-marker')).toHaveLength(1);
    expect(root.querySelectorAll('.net-point.net-loss')).toHaveLength(1);
    expect(root.querySelectorAll('.net-point.net-gain')).toHaveLength(2);
    expect(root.querySelector('details > summary')?.textContent).toContain('data table');
    expect(root.querySelector('.empty-marker title')?.textContent).toContain('Mar 2026: No recorded transactions');
    expect(root.querySelector('tbody')?.textContent).toContain('-6.20 EUR');
    checkGeometry(root);
  });

  it('shows a single recorded point for one month and marks all-zero empty selections', () => {
    const single = render([month(2026, 1, '0.00')], 'net');
    expect(single.querySelectorAll('.net-point')).toHaveLength(1);
    expect(single.querySelectorAll('.trend-segment')).toHaveLength(0);
    checkGeometry(single);
    const empty = render([month(2026, 1, '0.00', 0)]);
    expect(empty.querySelectorAll('.empty-dash')).toHaveLength(1);
    expect(empty.querySelectorAll('.wins-bar')).toHaveLength(0);
    expect(empty.querySelector('tbody')?.textContent).toContain('0 — No recorded transactions');
    checkGeometry(empty);
  });

  it('renders a partial year using the supplied totals and counts without annualizing', () => {
    const { month: _, ...year } = month(2026, 1, '-20.41', 19, true);
    const root = render([year]);
    expect(root.querySelector('.period-label')?.textContent?.trim()).toBe('2026*');
    expect(root.querySelector('tbody')?.textContent).toMatch(/2026.*Partial.*45\.07 EUR.*35\.08 EUR.*-20\.41 EUR.*19/s);
    checkGeometry(root);
  });

  it('maintains spacing for all 60 labels and preserves large values and small cents', () => {
    const periods = Array.from({ length: 60 }, (_, i) => month(2022 + Math.floor(i / 12), i % 12 + 1, '0.01'));
    periods[0].totals.totalWins = '9007199254740993.19';
    const root = render(periods);
    const labels = [...root.querySelectorAll('.period-label')];
    expect(labels).toHaveLength(60);
    expect(Number(labels[1].getAttribute('x')) - Number(labels[0].getAttribute('x'))).toBeGreaterThanOrEqual(70);
    expect(root.querySelector('.scroll-region')?.getAttribute('tabindex')).toBe('0');
    expect(root.querySelectorAll('tbody tr')).toHaveLength(60);
    expect(root.querySelector('tbody')?.textContent).toContain('9007199254740993.19 EUR');
    expect(root.querySelector('tbody')?.textContent).toContain('0.01 EUR');
    checkGeometry(root);
  });

  it('shows the empty message and omits malformed SVG geometry', () => {
    const empty = render([]);
    expect(empty.textContent).toContain('No calendar periods available');
    expect(empty.querySelector('svg')).toBeNull();
    const item = month(2026, 1, 'unexpected');
    item.totals.totalLosses = 'unexpected';
    const badNet = render([item], 'net');
    const badBar = render([item]);
    expect(badNet.querySelector('.net-point')).toBeNull();
    expect(badBar.querySelector('.losses-bar')).toBeNull();
    checkGeometry(badNet);
    checkGeometry(badBar);
  });
});
