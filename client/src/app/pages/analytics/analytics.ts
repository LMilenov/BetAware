import { DEMO_WORKSPACE, WORKSPACE_ANALYTICS } from '../../workspace/workspace-data';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { Subscription } from 'rxjs';
import { AnalyticsPeriod, AnalyticsResponse } from '../../services/analytics';
import { Auth } from '../../services/auth';
import { formatCalendarDate } from '../../utils/calendar-date';
import { EurAmountPipe } from '../../utils/eur-amount.pipe';
import { AnalyticsPreset, browserCalendar, presetPeriod, rangeError } from './analytics-dates';
import { AnalyticsChart } from './chart/analytics-chart';
import { SmartInsights } from './insights/smart-insights';
import { UiIcon, UiIconName } from '../../components/ui-icon/ui-icon';

type Tone = 'gain' | 'loss' | 'info';

interface SummaryCard {
  id: string;
  label: string;
  icon: UiIconName;
  tone: Tone;
  amount?: string | null;
  count?: number;
  detail?: string;
}

function resultTone(exact: string): Tone {
  return exact === '0.00' ? 'info' : exact.startsWith('-') ? 'loss' : 'gain';
}

type View =
  | { kind: 'loading' }
  | { kind: 'success'; report: AnalyticsResponse }
  | { kind: 'invalid' | 'error' | 'unauthorized' };

@Component({
  selector: 'app-analytics',
  imports: [EurAmountPipe, AnalyticsChart, SmartInsights, UiIcon],
  templateUrl: './analytics.html',
  styleUrls: ['../date-range-controls.css', './analytics.css']
})
export class Analytics {
  protected readonly demoWorkspace = inject(DEMO_WORKSPACE, { optional: true });
  private readonly api = inject(WORKSPACE_ANALYTICS);
  private readonly auth = inject(Auth);
  private request?: Subscription;
  private requestVersion = 0;
  private readonly owner = signal(this.currentOwner());
  private readonly view = signal<View | null>(null);
  private readonly requestedPeriod = signal<AnalyticsPeriod | null>(null);

  protected readonly mode = signal<AnalyticsPreset | 'custom'>(12);
  protected readonly draft = signal<AnalyticsPeriod>({ startDate: '', endDate: '' });
  protected readonly draftError = signal('');
  protected readonly today = signal(browserCalendar().today);
  protected readonly state = computed(() => this.owner() === this.currentOwner() && this.owner()
    ? this.view()
    : null);
  protected readonly report = computed(() => {
    const state = this.state();
    return state?.kind === 'success' ? state.report : null;
  });
  protected readonly appliedPeriod = computed(() =>
    this.state() ? this.report()?.period ?? this.requestedPeriod() : null);
  protected readonly cards = computed<SummaryCard[]>(() => {
    const summary = this.report()?.summary;
    if (!summary) return [];

    const kind = summary.netResult === '0.00' ? 'Net Result'
      : summary.netResult.startsWith('-') ? 'Net Loss' : 'Net Gain';
    return [
      { id: 'net', label: kind, icon: 'balance', tone: resultTone(summary.netResult),
        amount: summary.netResult.replace(/^-/, '') },
      { id: 'wins', label: 'Total Wins', icon: 'investments', tone: 'gain', amount: summary.totalWins },
      { id: 'losses', label: 'Total Losses', icon: 'down', tone: 'loss', amount: summary.totalLosses },
      { id: 'recorded', label: 'Recorded Transactions', icon: 'transactions', tone: 'info',
        count: summary.transactionCount },
      { id: 'average', label: 'Average Monthly Net Loss', icon: 'dashboard', tone: 'info',
        amount: summary.averageMonthlyNetLoss,
        detail: `${summary.fullMonthsUsedForAverage} full ${summary.fullMonthsUsedForAverage === 1 ? 'month' : 'months'} in period` },
      { id: 'largest', label: 'Largest Recorded Loss', icon: 'alert', tone: 'loss', amount: summary.largestIndividualLoss }
    ];
  });
  protected readonly comparisonRows = computed(() => {
    const comparison = this.report()?.comparison;
    return comparison ? [
      { label: 'Wins difference', delta: comparison.winsDelta, percent: comparison.winsChangePercent, tone: 'info' },
      { label: 'Losses difference', delta: comparison.lossesDelta, percent: comparison.lossesChangePercent,
        tone: comparison.lossesDelta !== '0.00' && !comparison.lossesDelta.startsWith('-') ? 'loss' : 'info' },
      { label: 'Net result difference', delta: comparison.netResultDelta, tone: resultTone(comparison.netResultDelta) }
    ] : [];
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.cancelRequest());
    effect(() => {
      const session = this.currentOwner();
      untracked(() => {
        this.cancelRequest();
        this.owner.set(session);
        this.view.set(null);
        this.requestedPeriod.set(null);
        this.mode.set(12);
        this.draft.set({ startDate: '', endDate: '' });
        this.draftError.set('');
        if (session) this.loadPreset(12);
      });
    });
  }

  protected selectPeriod(value: string): void {
    this.draftError.set('');
    if (value === 'custom') {
      this.today.set(browserCalendar().today);
      this.draft.set(this.appliedPeriod() ?? { startDate: '', endDate: '' });
      this.mode.set('custom');
    } else if (value === '3' || value === '6' || value === '12' || value === '24') {
      this.mode.set(Number(value) as AnalyticsPreset);
      this.loadPreset(Number(value) as AnalyticsPreset);
    }
  }

  protected editDate(field: keyof AnalyticsPeriod, value: string): void {
    this.draft.update(period => ({ ...period, [field]: value }));
    this.draftError.set('');
  }

  protected applyCustom(): void {
    const calendar = browserCalendar();
    const period = this.draft();
    this.today.set(calendar.today);
    const error = rangeError(period, calendar.today);
    this.draftError.set(error);
    if (!error) this.load(period, calendar.timeZone);
  }

  protected retry(): void {
    const period = this.requestedPeriod();
    if (period && this.state()?.kind === 'error') {
      this.load(period, browserCalendar().timeZone, true);
    }
  }

  protected periodLabel(period: AnalyticsPeriod): string {
    return `${formatCalendarDate(period.startDate)} – ${formatCalendarDate(period.endDate)}`;
  }

  protected signed(value: string): string {
    return value === '0.00' || value.startsWith('-') ? value : '+' + value;
  }

  private loadPreset(months: AnalyticsPreset): void {
    const calendar = browserCalendar();
    this.today.set(calendar.today);
    this.load(presetPeriod(months, calendar.today), calendar.timeZone);
  }

  private load(period: AnalyticsPeriod, timeZone: string, retry = false): void {
    const session = this.requestOwner();
    if (!session || session !== this.owner()) return;

    const previous = this.requestedPeriod();
    if (!retry && previous?.startDate === period.startDate && previous.endDate === period.endDate) return;

    this.cancelRequest();
    const version = this.requestVersion;
    this.requestedPeriod.set(period);
    this.view.set({ kind: 'loading' });
    this.request = this.api.get(period, timeZone).subscribe({
      next: report => {
        if (version === this.requestVersion && session === this.requestOwner()) {
          this.view.set({ kind: 'success', report });
        }
      },
      error: (error: unknown) => {
        if (version !== this.requestVersion || session !== this.requestOwner()) return;

        if (error instanceof HttpErrorResponse && error.status === 401) {
          this.view.set({ kind: 'unauthorized' });
        } else if (error instanceof HttpErrorResponse && error.status === 400) {
          this.view.set({ kind: 'invalid' });
        } else {
          this.view.set({ kind: 'error' });
        }
      },
    });
  }

  private currentOwner(): object | null {
    return this.demoWorkspace ? this.demoWorkspace.owner() : this.auth.currentSession();
  }

  private requestOwner(): object | null {
    return this.demoWorkspace ? this.demoWorkspace.requestOwner() : this.auth.getRequestSession();
  }

  private cancelRequest(): void {
    this.requestVersion++;
    this.request?.unsubscribe();
  }
}
