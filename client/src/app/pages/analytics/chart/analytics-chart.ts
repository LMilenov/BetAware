import { Component, computed, input } from '@angular/core';
import { formatCalendarDate } from '../../../utils/calendar-date';
import { EurAmountPipe } from '../../../utils/eur-amount.pipe';
import { ChartMode, ChartPeriod, chartGeometry, periodName } from './chart-geometry';

@Component({
  selector: 'app-analytics-chart',
  imports: [EurAmountPipe],
  templateUrl: './analytics-chart.html',
  styleUrl: './analytics-chart.css',
})
export class AnalyticsChart {
  readonly chartId = input.required<string>();
  readonly heading = input.required<string>();
  readonly mode = input.required<ChartMode>();
  readonly periods = input.required<readonly ChartPeriod[]>();

  protected readonly plot = computed(() => chartGeometry(this.periods(), this.mode()));
  protected readonly isTrend = computed(() => this.mode() === 'net');
  protected readonly hasPartial = computed(() => this.periods().some(period => period.isPartial));
  protected readonly periodName = periodName;
  protected readonly formatDate = formatCalendarDate;
}
