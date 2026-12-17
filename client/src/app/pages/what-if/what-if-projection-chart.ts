import { Component, computed, input, signal } from '@angular/core';
import type { WhatIfProjectionPoint } from '../../simulation/what-if.models';
import { EurAmountPipe } from '../../utils/eur-amount.pipe';

interface ProjectionSeries {
  id: number;
  label: string;
  points: readonly WhatIfProjectionPoint[];
}

@Component({
  selector: 'app-what-if-projection-chart',
  imports: [EurAmountPipe],
  templateUrl: './what-if-projection-chart.html',
  styleUrl: './what-if-projection-chart.css',
})
export class WhatIfProjectionChart {
  readonly series = input.required<readonly ProjectionSeries[]>();
  readonly months = input.required<number>();
  protected readonly tableOpen = signal(false);

  protected readonly plot = computed(() => {
    const months = this.months();
    const series = this.series();
    // Geometry is bounded to the engine's maximum projection. Labels and table keep exact strings.
    let top = '0.00';
    for (const row of series) {
      const last = row.points.at(-1)?.projectedSavings ?? '0.00';
      if (Number(last) > Number(top)) top = last;
    }
    const scale = Number(top) || 1;
    const middle = Math.floor(months / 2);
    return {
      top,
      ticks: middle > 0 ? [0, middle, months] : [0, months],
      lines: series.map(row => ({
        ...row,
        coordinates: row.points.map(point =>
          `${30 + 470 * point.month / months},${142 - 112 * Number(point.projectedSavings) / scale}`).join(' '),
      })),
    };
  });
}
