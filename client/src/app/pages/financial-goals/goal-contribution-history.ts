import { Component, input, output } from '@angular/core';
import { GoalContributionDto } from '../../services/financial-goals.models';
import { EurAmountPipe } from '../../utils/eur-amount.pipe';
import { formatCalendarDate } from './goal-input';

@Component({
  selector: 'app-goal-contribution-history',
  imports: [EurAmountPipe],
  template: `
    <section aria-labelledby="goal-history-title" [attr.aria-busy]="loading()">
      <h3 id="goal-history-title">Contribution history</h3>
      @if (notice()) { <p role="status">{{ notice() }}</p> }
      @if (loading() && !entries().length) { <p role="status">Loading contribution history…</p> }
      @if (!loading() && !entries().length && !error()) { <p>No recorded contributions yet.</p> }
      @if (entries().length) {
        <ul aria-label="Recorded contributions">
          @for (entry of entries(); track entry.id) {
            <li>
              <div><strong>{{ entry.amount | eurAmount }}</strong>
                <time [attr.datetime]="entry.contributionDate">{{ date(entry.contributionDate) }}</time>
                @if (entry.note) { <p>{{ entry.note }}</p> }
              </div>
              <div class="actions">
                <button type="button" [disabled]="disabled()" (click)="edit.emit(entry)">Edit contribution</button>
                <button type="button" [disabled]="disabled()" (click)="remove.emit(entry)">Delete contribution</button>
              </div>
            </li>
          }
        </ul>
      }
      @if (error()) { <p role="alert">{{ error() }}</p> }
      @if (error() || more()) {
        <button type="button" (click)="next.emit()" [disabled]="loading()">
          {{ loading() ? 'Loading…' : (error() ? 'Retry history' : 'Load more contributions') }}
        </button>
      }
    </section>
  `,
  styles: `
    :host { display: block; min-width: 0; }
    h3 { margin: 0; }
    p, time { color: #aab8c5; }
    ul { list-style: none; padding: 0; display: grid; gap: 8px; }
    li { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px;
      border: 1px solid #252f36; border-radius: 8px; padding: 12px; background: #11171d; overflow-wrap: anywhere; }
    li div { min-width: 0; }
    li strong { color: var(--brand); font-variant-numeric: tabular-nums; }
    time { display: block; margin-top: 5px; font-size: .875rem; font-variant-numeric: tabular-nums; }
    .actions button:last-child { color: var(--coral); }
    @media (max-width: 480px) {
      .actions, button { width: 100%; }
    }
    li p { margin: 4px 0 0; white-space: pre-wrap; }
    .actions { display: flex; flex-wrap: wrap; gap: 6px; }
    button { min-height: 44px; border: 1px solid #3b4650; color: #dce5eb; background: #121b22;
      border-radius: 8px; padding: 6px 10px; font: inherit; cursor: pointer; }
    button:disabled { opacity: .6; cursor: not-allowed; }
    [role="alert"] { color: #fca5a5; }
  `,
})
export class GoalContributionHistory {
  readonly entries = input.required<readonly GoalContributionDto[]>();
  readonly loading = input(false);
  readonly more = input(false);
  readonly disabled = input(false);
  readonly error = input('');
  readonly notice = input('');
  readonly edit = output<GoalContributionDto>();
  readonly remove = output<GoalContributionDto>();
  readonly next = output<void>();
  protected readonly date = formatCalendarDate;
}
