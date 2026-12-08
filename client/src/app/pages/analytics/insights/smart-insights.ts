import { Component, computed, input } from '@angular/core';
import type { AnalyticsResponse } from '../../../services/analytics';
import { formatCalendarDate } from '../../../utils/calendar-date';
import { EurAmountPipe } from '../../../utils/eur-amount.pipe';
import { generateAnalyticsInsights } from './analytics-insights';
import { UiIcon, UiIconName } from '../../../components/ui-icon/ui-icon';

@Component({
  selector: 'app-smart-insights',
  imports: [EurAmountPipe, UiIcon],
  templateUrl: './smart-insights.html',
  styleUrl: './smart-insights.css',
})
export class SmartInsights {
  readonly report = input.required<AnalyticsResponse>();

  protected readonly insights = computed(() => generateAnalyticsInsights(this.report()));
  protected readonly icons = {
    net: 'balance', losses: 'down', average: 'calendar', largest: 'alert',
  } satisfies Record<string, UiIconName>;
  protected readonly formatDate = formatCalendarDate;
}
