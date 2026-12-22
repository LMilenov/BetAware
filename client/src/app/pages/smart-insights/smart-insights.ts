import { EurAmountPipe } from '../../utils/eur-amount.pipe';
import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { UiIcon, type UiIconName } from '../../components/ui-icon/ui-icon';
import { WORKSPACE_INSIGHTS } from '../../insights/insights-data';
import { type Category, type Insight, type InsightsData, dashboardInsights, insightReport, monthAt } from '../../insights/insights-engine';
import { formatCalendarDate } from '../../utils/calendar-date';
import { DEMO_WORKSPACE, injectModelGoal, injectWorkspaceOwner, workspaceLink } from '../../workspace/workspace-data';

const categoryIcons: Record<Category, UiIconName> = {
  Trends: 'analytics', Activity: 'calendar', Goals: 'other',
};

type Owner = ReturnType<ReturnType<typeof injectWorkspaceOwner>>;
type State = { owner: Owner; status: 'loading' | 'error' } | { owner: Owner; status: 'loaded'; data: InsightsData };

@Component({
  selector: 'app-smart-insights',
  imports: [RouterLink, UiIcon, NgTemplateOutlet, EurAmountPipe],
  templateUrl: './smart-insights.html',
  styleUrl: './smart-insights.css',
})
export class SmartInsightsPage {
  private readonly provider = inject(WORKSPACE_INSIGHTS);
  private readonly owner = injectWorkspaceOwner();
  private readonly demo = inject(DEMO_WORKSPACE, { optional: true });
  private readonly request = signal(0);
  private readonly state = signal<State | null>(null);
  protected readonly modelGoal = injectModelGoal();
  protected readonly date = formatCalendarDate;
  protected readonly allLink = workspaceLink(this.demo, '/smart-insights');
  protected readonly goalsLink = workspaceLink(this.demo, '/financial-goals');
  protected readonly simulatorLink = workspaceLink(this.demo, '/what-if');
  protected readonly groups: readonly { label: string; category: Category }[] = [
    { label: 'Financial Trends', category: 'Trends' },
    { label: 'Activity Patterns', category: 'Activity' },
    { label: 'Goals & Opportunities', category: 'Goals' },
  ];

  readonly compact = input(false);
  protected readonly current = computed(() => {
    const state = this.state();
    return state?.owner === this.owner() ? state : null;
  });
  private readonly data = computed(() => {
    const state = this.current();
    return state?.status === 'loaded' ? state.data : null;
  });
  protected readonly months = computed(() => {
    const data = this.data();
    if (!data) return [];
    const scope = Array.from({ length: 24 }, (_, i) => monthAt(data.asOfDate, -1 - i));
    const recorded = new Set([...data.activity, ...data.contributions].map(row => row.month));
    const oldest = scope.reduce((index, month, i) => recorded.has(month) ? i : index, -1);
    return scope.slice(0, Math.max(0, oldest) + 1);
  });
  protected readonly choice = signal('');
  protected readonly month = computed(() => this.months().includes(this.choice()) ? this.choice() : this.months()[0]);
  protected readonly report = computed(() => {
    const data = this.data();
    const month = this.month();
    return data && month ? insightReport(data, month) : null;
  });
  protected readonly goal = computed(() => this.data()?.featuredGoal);
  protected readonly goalProgress = computed(() => {
    const value = Number(this.goal()?.progressPercent);
    return Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : null;
  });
  protected readonly categoryIcons = categoryIcons;
  protected explanation(item: Insight) {
    if (!this.compact()) return item.explanation;
    switch (item.id) {
      case 'hypothetical-reduction': return 'Estimate at 25% of the historical baseline. No contribution is recorded.';
      case 'monthly-average': return 'Last 12 completed months, including months without records.';
      case 'latest-record': return 'Time since the latest valid recording. This describes records only.';
      default: return item.explanation;
    }
  }

  protected cardIcon(item: Insight): UiIconName {
    if (item.tone === 'positive') return 'down';
    switch (item.id) {
      case 'current-completed': return 'check';
      case 'hypothetical-reduction': return 'calculator';
      case 'monthly-contributions': return 'plus';
      case 'latest-record': return 'calendar';
      case 'weekend-share': return 'balance';
      default: return categoryIcons[item.category];
    }
  }

  protected readonly recapMetrics = computed(() => {
    const report = this.report();
    if (!report) return [];
    return [
      { label: 'Recorded net loss', value: report.net, icon: 'down', tone: 'Trends' },
      { label: 'Gross recorded losses', value: report.gross, icon: 'balance', tone: 'Trends' },
      { label: 'Recorded wins', value: report.wins, icon: 'transactions', tone: 'neutral' },
      { label: 'Valid transactions', value: report.recorded, icon: 'analytics', tone: 'Activity' },
      { label: 'Recorded contributions', value: report.contribution, icon: 'plus', tone: 'Goals',
        empty: 'No active entries recorded' },
      { label: 'Goals receiving contributions', value: report.contributingGoals, icon: 'other', tone: 'Goals' },
    ] satisfies { label: string; value: string | number | null; icon: UiIconName; tone: string; empty?: string }[];
  });

  protected readonly noGoals = computed(() => !this.data()?.featuredGoal && !this.data()?.completedGoals);
  protected readonly cards = computed(() => {
    const list = this.report()?.insights ?? [];
    return this.compact() ? dashboardInsights(list) : list;
  });
  protected readonly categoryCards = computed(() => {
    const cards = this.cards();
    return this.groups.map(group => ({ ...group, cards: cards.filter(item => item.category === group.category) }));
  });
  protected readonly monthLabel = (month: string) => new Intl.DateTimeFormat('en', {
    month: 'long', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(month + '-01T00:00:00Z'));

  constructor() {
    effect(onCleanup => {
      const owner = this.owner();
      this.request();
      this.state.set(null);
      this.choice.set('');
      if (!owner) return;
      this.state.set({ owner, status: 'loading' });
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      const sub = this.provider.get(zone).subscribe({
        next: data => {
          if (owner === this.owner()) this.state.set({ owner, status: 'loaded', data });
        },
        error: () => {
          if (owner === this.owner()) this.state.set({ owner, status: 'error' });
        },
      });
      onCleanup(() => sub.unsubscribe());
    });
  }

  protected retry() { this.request.update(value => value + 1); }
}
