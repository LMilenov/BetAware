import { Component, computed, input } from '@angular/core';
import type { AnalyticsResponse } from '../../../services/analytics';
import { formatCalendarDate } from '../../../utils/calendar-date';
import { EurAmountPipe } from '../../../utils/eur-amount.pipe';
import { generateAnalyticsInsights } from './analytics-insights';

@Component({
  selector: 'app-smart-insights',
  imports: [EurAmountPipe],
  templateUrl: './smart-insights.html',
  styleUrl: './smart-insights.css',
})
export class SmartInsights {
  readonly report = input.required<AnalyticsResponse>();

  protected readonly insights = computed(() => generateAnalyticsInsights(this.report()));
  protected readonly formatDate = formatCalendarDate;
}
