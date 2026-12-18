import { DOCUMENT } from '@angular/common';
import { Component, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { UiIcon } from '../../components/ui-icon/ui-icon';
import type { GoalDashboardSummaryDto } from '../../services/financial-goals.models';
import { financialRateLimitMessage } from '../../services/financial-requests';
import { EurAmountPipe } from '../../utils/eur-amount.pipe';
import { DEMO_WORKSPACE, WORKSPACE_GOAL_SUMMARY, injectModelGoal, injectWorkspaceOwner, workspaceLink } from '../../workspace/workspace-data';
import { calendarDelay, goalCalendar } from '../financial-goals/goal-input';

@Component({
  selector: 'app-dashboard-goals',
  imports: [EurAmountPipe, RouterLink, UiIcon],
  template: `
    <section aria-labelledby="dashboard-goals-title">
      <h2 id="dashboard-goals-title">Financial Goals</h2>
      @if (loading()) { <p role="status">Loading financial goals…</p> }
      @if (failed()) {
        <p role="alert">{{ failed() }}</p>
        <button type="button" (click)="load()">Retry goals</button>
      }
      @if (summary(); as data) {
        @if (data.activeCount || data.completedCount) {
          <div class="goal-counts">
            <span class="goal-status">Incomplete: {{ data.activeCount }}</span> ·
            <span class="goal-status" data-status="Overdue">Overdue: {{ data.overdueCount }}</span> ·
            <span class="goal-status" data-status="Completed">Completed: {{ data.completedCount }}</span>
          </div>
        } @else { <p>No financial goals yet.</p> }
        @if (data.featuredGoal; as goal) {
          <h3><app-ui-icon class="category-mark" [attr.data-category]="goal.category" [name]="goal.category" /> {{ goal.name }}</h3>
          <div class="goal-values">
            <div>Recorded savings: <strong>{{ goal.savedAmount | eurAmount }}</strong></div>
            <div>Target: <strong>{{ goal.targetAmount | eurAmount }}</strong></div>
            <div>Remaining: <strong>{{ goal.remainingAmount | eurAmount }}</strong></div>
          </div>
          <div class="goal-track">
            <progress aria-label="Featured goal progress" [value]="goal.progressPercent" max="100"></progress>
            <strong>{{ goal.progressPercent }}%</strong>
          </div>
          <button type="button" class="primary-action" (click)="modelGoal(goal.id)">
            <app-ui-icon name="calculator" /> <span>Model this goal</span>
          </button>
        }
      }
      <a [routerLink]="goalsLink">Open Financial Goals</a>
      <a [routerLink]="whatIfLink">Open What If</a>
    </section>
  `,
  styleUrl: './dashboard-goals.css',
})
export class DashboardGoals {
  private readonly provider = inject(WORKSPACE_GOAL_SUMMARY);
  private readonly demo = inject(DEMO_WORKSPACE, { optional: true });
  private readonly owner = injectWorkspaceOwner();
  private readonly document = inject(DOCUMENT);
  protected readonly goalsLink = workspaceLink(this.demo, '/financial-goals');
  protected readonly whatIfLink = workspaceLink(this.demo, '/what-if');
  protected readonly modelGoal = injectModelGoal();
  protected readonly summary = signal<GoalDashboardSummaryDto | null>(null);
  protected readonly loading = signal(false);
  protected readonly failed = signal('');
  private request?: Subscription;
  private timer?: ReturnType<typeof setTimeout>;
  private context = goalCalendar();

  constructor() {
    effect(() => {
      this.owner();
      this.demo?.owner();
      untracked(() => this.load());
    });
    this.document.addEventListener('visibilitychange', this.refreshCalendar);
    this.document.defaultView?.addEventListener('focus', this.refreshCalendar);
    this.refreshCalendar();
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.timer);
      this.request?.unsubscribe();
      this.document.removeEventListener('visibilitychange', this.refreshCalendar);
      this.document.defaultView?.removeEventListener('focus', this.refreshCalendar);
    });
  }

  protected load(): void {
    this.request?.unsubscribe();
    this.summary.set(null);
    const owner = this.owner();
    this.loading.set(!!owner);
    this.failed.set('');
    if (!owner) return;
    this.request = this.provider.summary(this.context.timeZone).subscribe({
      next: value => {
        if (this.owner() !== owner) return;
        this.summary.set(value);
        this.loading.set(false);
      },
      error: error => {
        if (this.owner() !== owner) return;
        this.failed.set(error.status === 429 ? financialRateLimitMessage : 'Financial Goals are temporarily unavailable.');
        this.loading.set(false);
      },
    });
  }

  private readonly refreshCalendar = (): void => {
    const next = goalCalendar();
    const previous = this.context;
    this.context = next;
    clearTimeout(this.timer);
    this.timer = setTimeout(this.refreshCalendar, calendarDelay(new Date(), next.timeZone === 'UTC'));
    if (previous.today !== next.today || previous.timeZone !== next.timeZone) this.load();
  };
}
