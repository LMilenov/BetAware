import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { calculateWhatIf } from '../../simulation/what-if-engine';
import { WhatIfProjectionChart } from './what-if-projection-chart';

describe('What If projection chart', () => {
  it.each([1, 120])('renders exact points and finite geometry for %s months with three scenarios', months => {
    const fixture = TestBed.createComponent(WhatIfProjectionChart);
    const baselines = ['0.00', '100000.00', '10.05'];
    fixture.componentRef.setInput('months', months);
    fixture.componentRef.setInput('series', baselines.map((monthlyBaseline, index) => ({
      id: index + 1, label: 'Scenario ' + (index + 1),
      points: calculateWhatIf({ monthlyBaseline, reductionPercent: index === 2 ? '50.00' : '100.00',
        asOfDate: '2028-01-31', horizonMonths: months }).points,
    })));
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const lines = [...root.querySelectorAll('polyline')];
    expect(lines).toHaveLength(3);
    expect(new Set(lines.map(line => line.getAttribute('points'))).size).toBe(3);
    for (const line of lines) {
      const points = line.getAttribute('points')!.split(' ');
      expect(points).toHaveLength(months + 1);
      expect(points[0]).toBe('30,142');
      expect(points.at(-1)).toMatch(/^500,\d/);
      expect(points.join(' ')).not.toMatch(/NaN|Infinity/);
    }
    expect(root.querySelector('.scale')?.textContent).toContain(months === 1 ? '100000.00 EUR' : '12000000.00 EUR');
    expect([...root.querySelectorAll('.months span')].map(tick => tick.textContent?.trim()))
      .toEqual(months === 1 ? ['0', '1'] : ['0', '60', '120']);
    expect(root.querySelector('svg')?.getAttribute('aria-labelledby')).toBe('what-if-chart-title what-if-chart-desc');
    expect(root.querySelector('svg text')).toBeNull();
    expect(root.querySelector('table')).toBeNull();
    const details = root.querySelector('details')!;
    details.open = true;
    details.dispatchEvent(new Event('toggle'));
    fixture.detectChanges();
    expect(root.querySelectorAll('tbody tr')).toHaveLength(months + 1);
    expect(root.querySelector('[role="region"]')?.getAttribute('tabindex')).toBe('0');
    expect(root.querySelector('caption')?.textContent).toBe('Cumulative savings in EUR');
    expect(root.querySelectorAll('thead th[scope="col"]')).toHaveLength(4);
    expect(root.querySelector('tbody th[scope="row"]')?.textContent).toBe('0');
    expect(root.querySelector('summary')?.textContent).toContain('Exact projection table');
    expect(root.querySelector('tbody tr')?.textContent).toContain('0.00 EUR');
    expect(root.querySelector('tbody tr:last-child')?.textContent).toContain(months === 1 ? '100000.00 EUR' : '12000000.00 EUR');
    expect(root.querySelector('[aria-label="Scenario legend"]')?.textContent).toContain('Scenario 3');
  });
});
