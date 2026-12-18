import { UiIcon } from '../../components/ui-icon/ui-icon';
import { Component, computed, input } from '@angular/core';
import { FinancialGoalDto } from '../../services/financial-goals.models';
import { EurAmountPipe } from '../../utils/eur-amount.pipe';
import { categoryLabel, formatCalendarDate, shortDeadline } from './goal-input';

@Component({
  selector: 'app-goal-card',
  imports: [UiIcon, EurAmountPipe],
  template: `
    <article>
      <header><span><app-ui-icon class="category-mark" [attr.data-category]="goal().category" [name]="goal().category" /> {{ category(goal().category) }}</span>
        <strong class="goal-status" [attr.data-status]="goal().status">{{ goal().status }}</strong></header>
      <h3>{{ goal().name }}</h3>
      @if (goal().description) { <p class="description">{{ goal().description }}</p> }
      <dl class="goal-values">
        <div><dt>Recorded savings</dt><dd>{{ goal().savedAmount | eurAmount }}</dd></div>
        <div><dt>Target amount</dt><dd>{{ goal().targetAmount | eurAmount }}</dd></div>
        <div><dt>Remaining amount</dt><dd>{{ goal().remainingAmount | eurAmount }}</dd></div>
      </dl>
      <progress [attr.aria-label]="'Progress for ' + goal().name" [value]="bar()" max="100"></progress>
      <p class="caption"><strong>{{ goal().progressPercent }}%</strong> recorded toward target</p>
      <dl class="dates">
        <div><dt>Target date</dt><dd>{{ goal().targetDate ? date(goal().targetDate) : 'No target date' }}</dd></div>
        @if (goal().daysRemaining !== null && goal().status !== 'Completed') {
          <div><dt>Time remaining</dt>
            <dd>{{ goal().daysRemaining === 0 ? 'Due today' : (goal().status === 'Overdue'
              ? -(goal().daysRemaining ?? 0) + ' days overdue' : goal().daysRemaining + ' days remaining') }}</dd>
          </div>
        }
        <div>
          <dt>{{ short() ? 'Due by target date' : 'Required monthly savings' }}</dt>
          <dd>{{ goal().requiredMonthlySavings !== null ? (goal().requiredMonthlySavings! | eurAmount) : 'Unavailable' }}</dd>
        </div>
      </dl>
    </article>
  `,
  styles: `
    :host { display: block; min-width: 0; }
    article { border: 1px solid #252f36; border-radius: 12px; background: #11171d; padding: 18px; }
    header, dl { display: flex; flex-wrap: wrap; gap: 12px 20px; justify-content: space-between; }
    header, dt, .caption { color: #aab8c5; font-size: .88rem; }
    header { align-items: center; }
    .caption strong { color: var(--brand); }
    h3 { margin: 8px 0; }
    h3, .description, dd { overflow-wrap: anywhere; }
    .description { color: #cbd6df; white-space: pre-wrap; }
    dl { margin: 14px 0 10px; }
    dd { margin: 4px 0 0; color: #f2f5f3; font-weight: 600; font-variant-numeric: tabular-nums; }
    .dates { justify-content: flex-start; }
    progress { width: 100%; accent-color: #4ade80; }
    .caption { margin: 2px 0 0; }
  `,
})
export class GoalCard {
  readonly goal = input.required<FinancialGoalDto>();
  protected readonly category = categoryLabel;
  protected readonly date = formatCalendarDate;
  protected readonly bar = computed(() => Math.min(100, Number(this.goal().progressPercent)));
  protected readonly short = computed(() => {
    const goal = this.goal();
    return goal.status === 'Active' && goal.targetDate !== null && shortDeadline(goal.asOfDate, goal.targetDate);
  });
}
