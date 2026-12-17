import { DOCUMENT } from '@angular/common';
import { Component, computed, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { Subscription } from 'rxjs';
import type { FinancialGoalDto } from '../../services/financial-goals.models';
import { WORKSPACE_FINANCIAL_GOALS, WORKSPACE_WHAT_IF_BASELINE, injectGoalHandoff, injectWorkspaceOwner } from '../../workspace/workspace-data';
import { financialRateLimitMessage } from '../../services/financial-requests';
import { calculateWhatIf } from '../../simulation/what-if-engine';
import type { WhatIfHistoricalBaselineDto, WhatIfInput, WhatIfResult } from '../../simulation/what-if.models';
import { formatCalendarDate } from '../../utils/calendar-date';
import { EurAmountPipe } from '../../utils/eur-amount.pipe';
import { calendarDelay, goalCalendar } from '../financial-goals/goal-input';
import { WhatIfProjectionChart } from './what-if-projection-chart';

type Mode = 'Historical' | 'Manual';
type LoadState = 'idle' | 'loading' | 'ready' | 'error' | 'rate-limited';
interface Scenario {
  id: number;
  mode: Mode;
  amount: string;
  reduction: string;
}

const initial: Scenario = { id: 1, mode: 'Historical', amount: '', reduction: '25.00' };

function canonicalHundredths(raw: string, maximum: number): string | null {
  const match = /^([0-9]{1,6})(?:\.([0-9]{1,2}))?$/.exec(raw.trim());
  if (!match) return null;
  const whole = Number(match[1]);
  const fraction = (match[2] ?? '').padEnd(2, '0');
  // The bounded integer is a validator. Only canonical strings reach the BigInt engine.
  return whole * 100 + Number(fraction) <= maximum ? whole + '.' + fraction : null;
}

@Component({
  selector: 'app-what-if',
  imports: [EurAmountPipe, WhatIfProjectionChart],
  templateUrl: './what-if.html',
  styleUrl: './what-if.css',
})
export class WhatIfPage {
  private readonly workspaceOwner = injectWorkspaceOwner();
  private readonly handoff = injectGoalHandoff();
  private readonly baselineApi = inject(WORKSPACE_WHAT_IF_BASELINE);
  private readonly goalsApi = inject(WORKSPACE_FINANCIAL_GOALS);
  private readonly document = inject(DOCUMENT);
  private readonly destroy = inject(DestroyRef);
  private owner: object | string | null = null;
  private baselineRead?: Subscription;
  private goalsRead?: Subscription;
  private timer?: ReturnType<typeof setTimeout>;
  private nextId = 2;
  private readonly projections = new Map<number, { key: string; result: WhatIfResult }>();

  protected readonly rateLimitMessage = financialRateLimitMessage;
  protected readonly scenarios = signal<Scenario[]>([initial]);
  protected readonly horizonText = signal('12');
  protected readonly goalId = signal('');
  protected readonly goals = signal<readonly FinancialGoalDto[]>([]);
  protected readonly goalState = signal<LoadState>('idle');
  protected readonly history = signal<WhatIfHistoricalBaselineDto | null>(null);
  protected readonly historyState = signal<LoadState>('idle');
  protected readonly historyInUse = computed(() => this.scenarios().some(item => item.mode === 'Historical'));
  protected readonly selectedGoal = computed(() => this.goals().find(goal => goal.id === this.goalId()));
  protected readonly formatDate = formatCalendarDate;
  private readonly calendar = signal(goalCalendar());

  protected readonly horizon = computed(() => {
    const raw = this.horizonText();
    if (!/^[0-9]{1,3}$/.test(raw)) return null;
    const value = Number(raw);
    return value >= 1 && value <= 120 ? value : null;
  });

  protected readonly models = computed(() => {
    const goal = this.selectedGoal();
    const horizon = this.horizon();
    const history = this.history();
    const today = this.calendar().today;
    return this.scenarios().map((item, index) => {
      const manual = canonicalHundredths(item.amount, 10_000_000);
      const reduction = canonicalHundredths(item.reduction, 10_000);
      const baseline = item.mode === 'Manual' ? manual
        : history?.status === 'Available' ? history.monthlyBaseline : null;
      const asOfDate = item.mode === 'Historical' && history ? history.asOfDate : today;
      const result = baseline !== null && reduction !== null && horizon !== null
        ? this.project(item.id, { monthlyBaseline: baseline, reductionPercent: reduction, horizonMonths: horizon, asOfDate,
            goal: goal && { remainingAmount: goal.remainingAmount, targetDate: goal.targetDate } })
        : null;
      return { item, label: index === 0 ? 'Primary scenario' : 'Comparison ' + (item.id - 1),
        manual, reduction, result };
    });
  });
  protected readonly series = computed(() => this.models().flatMap(({ item, label, result }) =>
    result ? [{ id: item.id, label, points: result.points }] : []));

  constructor() {
    effect(() => {
      const owner = this.workspaceOwner();
      if (owner !== this.owner) untracked(() => this.sessionChanged(owner));
    });
    this.document.addEventListener('visibilitychange', this.onCalendarChange);
    this.document.defaultView?.addEventListener('focus', this.onCalendarChange);
    this.scheduleCalendar();
    this.destroy.onDestroy(() => {
      this.baselineRead?.unsubscribe();
      this.goalsRead?.unsubscribe();
      clearTimeout(this.timer);
      this.document.removeEventListener('visibilitychange', this.onCalendarChange);
      this.document.defaultView?.removeEventListener('focus', this.onCalendarChange);
    });
  }

  protected update(id: number, patch: Partial<Pick<Scenario, 'mode' | 'amount' | 'reduction'>>): void {
    this.scenarios.update(items => items.map(item => item.id === id ? { ...item, ...patch } : item));
    if (patch.mode) this.syncHistory();
  }

  protected setSlider(id: number, raw: string): void {
    const hundredths = raw.padStart(3, '0');
    this.update(id, { reduction: String(Number(hundredths.slice(0, -2))) + '.' + hundredths.slice(-2) });
  }

  protected add(): void {
    if (this.scenarios().length === 3) return;
    this.scenarios.update(items => [...items, { ...items[0], id: this.nextId++ }]);
    this.syncHistory();
  }

  protected remove(id: number): void {
    if (id === initial.id) return;
    this.projections.delete(id);
    this.scenarios.update(items => items.filter(item => item.id !== id));
    this.syncHistory();
  }

  protected loadHistory(): void {
    const owner = this.owner;
    if (!this.isCurrent(owner) || !this.historyInUse()) return;
    this.baselineRead?.unsubscribe();
    this.history.set(null);
    this.historyState.set('loading');
    this.baselineRead = this.baselineApi.get(this.calendar().timeZone).subscribe({
      next: value => {
        if (!this.isCurrent(owner)) return;
        this.history.set(value);
        this.historyState.set('ready');
      },
      error: error => {
        if (this.isCurrent(owner)) this.historyState.set(error.status === 429 ? 'rate-limited' : 'error');
      },
    });
  }

  protected loadGoals(): void {
    const owner = this.owner;
    if (!this.isCurrent(owner)) return;
    this.goalsRead?.unsubscribe();
    this.goalState.set('loading');
    this.goalsRead = this.goalsApi.list(this.calendar().timeZone).subscribe({
      next: ({ items }) => {
        if (!this.isCurrent(owner)) return;
        this.goals.set(items);
        if (!items.some(item => item.id === this.goalId())) this.goalId.set('');
        this.goalState.set('ready');
      },
      error: error => {
        if (!this.isCurrent(owner)) return;
        this.goals.set([]);
        this.goalId.set('');
        this.goalState.set(error.status === 429 ? 'rate-limited' : 'error');
      },
    });
  }

  private project(id: number, inputs: WhatIfInput): WhatIfResult {
    const key = JSON.stringify(inputs);
    const previous = this.projections.get(id);
    if (previous?.key === key) return previous.result;
    const result = calculateWhatIf(inputs);
    this.projections.set(id, { key, result });
    return result;
  }

  private isCurrent(owner: object | string | null): boolean {
    return owner !== null && !this.destroy.destroyed && owner === this.owner && owner === this.workspaceOwner();
  }

  private sessionChanged(owner: object | string | null): void {
    this.baselineRead?.unsubscribe();
    this.goalsRead?.unsubscribe();
    this.owner = owner;
    this.nextId = 2;
    this.projections.clear();
    this.scenarios.set([initial]);
    this.horizonText.set('12');
    this.goalId.set(this.handoff(owner) ?? '');
    this.goals.set([]);
    this.goalState.set('idle');
    this.history.set(null);
    this.historyState.set('idle');
    this.calendar.set(goalCalendar());
    this.scheduleCalendar();
    if (owner) {
      this.loadHistory();
      this.loadGoals();
    }
  }

  private syncHistory(): void {
    if (!this.historyInUse()) {
      if (this.historyState() === 'loading') {
        this.baselineRead?.unsubscribe();
        this.historyState.set('idle');
      }
    } else if (this.historyState() === 'idle') {
      this.loadHistory();
    }
  }

  private scheduleCalendar(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(this.onCalendarChange, calendarDelay(new Date(), this.calendar().timeZone === 'UTC'));
  }

  private readonly onCalendarChange = (): void => {
    const before = this.calendar();
    const next = goalCalendar();
    if (next.today !== before.today || next.timeZone !== before.timeZone) {
      this.calendar.set(next);
      this.baselineRead?.unsubscribe();
      this.history.set(null);
      this.historyState.set('idle');
      this.goals.set([]);
      this.syncHistory();
      this.loadGoals();
    }
    this.scheduleCalendar();
  };
}
