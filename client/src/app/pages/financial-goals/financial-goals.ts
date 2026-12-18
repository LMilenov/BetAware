import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { UiIcon } from '../../components/ui-icon/ui-icon';
import { HttpErrorResponse } from '@angular/common/http';
import { afterNextRender, Component, computed, DestroyRef, effect, inject, Injector, signal, untracked } from '@angular/core';
import { Observable, Subscription, catchError, forkJoin, of, throwError } from 'rxjs';
import { Modal } from '../../components/modal/modal';
import {
  FinancialGoalDto, FinancialGoalProblemCode, GoalContributionDto, UpdateFinancialGoalDto, UpdateGoalContributionDto,
} from '../../services/financial-goals.models';
import { financialRateLimitMessage } from '../../services/financial-requests';
import { EurAmountPipe } from '../../utils/eur-amount.pipe';
import { DEMO_WORKSPACE, WORKSPACE_FINANCIAL_GOALS, injectModelGoal, injectWorkspaceOwner } from '../../workspace/workspace-data';
import { GoalCard } from './goal-card';
import { GoalContributionForm } from './goal-contribution-form';
import { GoalContributionHistory } from './goal-contribution-history';
import { GoalForm } from './goal-form';
import { calendarDelay, categoryLabel, formatCalendarDate, goalCalendar } from './goal-input';
import { GoalCreation, GoalRecovery, PendingGoalOperation } from './goal-recovery';

type Dialog =
  | { kind: 'newGoal' }
  | { kind: 'editGoal' | 'deleteGoal'; goal: FinancialGoalDto }
  | { kind: 'newEntry'; goal: FinancialGoalDto }
  | { kind: 'editEntry' | 'deleteEntry'; goal: FinancialGoalDto; entry: GoalContributionDto };

type ReadSlot = 'list' | 'detail' | 'history' | 'review';
type Review = { goal: FinancialGoalDto | null; entry?: GoalContributionDto | null };

const messages: Partial<Record<FinancialGoalProblemCode, string>> = {
  goal_limit: 'You already have 25 goals. Delete a goal to create another.',
  contribution_limit: 'This goal has reached its limit of 500 lifetime contributions, including removed entries.',
  request_id_conflict: 'This creation request was already used. Review your current records before starting a new one.',
  invalid_time_zone: 'The API did not accept your calendar time zone. Refresh and check your browser settings.',
  invalid_precondition: 'The goal version is invalid. Reload the current goal.',
  precondition_required: 'The goal version is missing. Reload the current goal.',
  version_limit: 'This goal cannot accept further changes.',
  write_busy: 'The goal is busy. Review the current records before trying again.',
  request_too_large: 'The request is too large. Shorten the entered text.',
};

function codeOf(error: HttpErrorResponse): FinancialGoalProblemCode | undefined {
  return typeof error.error?.code === 'string' ? error.error.code : undefined;
}

function readError(error: HttpErrorResponse): string {
  if (error.status === 429) return financialRateLimitMessage;
  if (error.status === 401) return 'Your session has ended. Sign in again.';
  if (error.status === 404) return 'This record is no longer available.';
  return messages[codeOf(error)!] ?? 'Financial Goals could not be loaded. Try again.';
}

function nullableRead<T>(request: Observable<T>): Observable<T | null> {
  return request.pipe(catchError((error: HttpErrorResponse) =>
    error.status === 404 ? of(null) : throwError(() => error)));
}

@Component({
  selector: 'app-financial-goals',
  imports: [UiIcon, GoalCard, GoalForm, GoalContributionForm, GoalContributionHistory, Modal, NgTemplateOutlet, EurAmountPipe],
  templateUrl: './financial-goals.html',
  styleUrl: './financial-goals.css',
})
export class FinancialGoalsPage {
  private readonly api = inject(WORKSPACE_FINANCIAL_GOALS);
  private readonly workspaceOwner = injectWorkspaceOwner();
  private readonly demo = inject(DEMO_WORKSPACE, { optional: true });
  protected readonly maxGoals = this.demo ? 10 : 25;
  protected readonly modelGoal = injectModelGoal();
  private readonly recovery = inject(GoalRecovery);
  private readonly destroy = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly document = inject(DOCUMENT);
  private readonly reads = new Map<ReadSlot, Subscription>();
  private write?: Subscription;
  private timer?: ReturnType<typeof setTimeout>;
  private owner: object | string | null = null;
  private context = goalCalendar();

  protected readonly category = categoryLabel;
  protected readonly date = formatCalendarDate;
  protected readonly goals = signal<FinancialGoalDto[]>([]);
  protected readonly listing = signal(false);
  protected readonly listError = signal('');
  protected readonly selectedId = signal<string | null>(null);
  protected readonly selected = signal<FinancialGoalDto | null>(null);
  protected readonly loadingGoal = signal(false);
  protected readonly goalError = signal('');
  protected readonly detailMissing = signal(false);
  protected readonly entries = signal<GoalContributionDto[]>([]);
  protected readonly cursor = signal<string | null>(null);
  protected readonly loadingHistory = signal(false);
  protected readonly historyError = signal('');
  protected readonly historyNotice = signal('');
  protected readonly announcement = signal('');
  protected readonly dialog = signal<Dialog | null>(null);
  protected readonly saving = signal(false);
  protected readonly mutationError = signal('');
  protected readonly fields = signal<Readonly<Record<string, string>>>({});
  protected readonly review = signal<Review | null>(null);
  protected readonly reviewing = signal(false);
  protected readonly reviewRequired = signal(false);
  protected readonly reviewUnavailable = signal(false);
  protected readonly pending = this.recovery.operation;
  protected readonly pendingConflict = signal(false);
  protected readonly reviewedConflict = signal(false);
  protected readonly canResolveConflict = computed(() => {
    const operation = this.pending();
    if (!operation || !this.reviewedConflict() || this.listing() || this.listError()) return false;
    if (operation.kind !== 'contribution') return true;
    return this.selectedId() === operation.goalId && !this.loadingGoal() && !this.loadingHistory() &&
      !this.historyError() && (!this.goalError() || this.detailMissing());
  });
  protected readonly calendarDay = signal(this.context.today);
  protected readonly today = computed(() => this.selected()?.asOfDate ?? this.calendarDay());
  protected readonly canChange = computed(() => !this.saving() && !this.pending());
  protected readonly dialogBlocked = computed(() =>
    this.saving() || this.reviewing() || this.reviewRequired() || this.reviewUnavailable() || this.pending() !== null);

  constructor() {
    effect(() => {
      const current = this.workspaceOwner();
      if (current !== this.owner) untracked(() => this.sessionChanged(current));
    });
    this.document.addEventListener('visibilitychange', this.onCalendarChange);
    this.document.defaultView?.addEventListener('focus', this.onCalendarChange);
    this.scheduleCalendar();
    this.destroy.onDestroy(() => {
      this.cancelReads();
      this.write?.unsubscribe();
      clearTimeout(this.timer);
      this.document.removeEventListener('visibilitychange', this.onCalendarChange);
      this.document.defaultView?.removeEventListener('focus', this.onCalendarChange);
    });
  }

  private sessionChanged(owner: object | string | null): void {
    this.cancelReads();
    this.write?.unsubscribe();
    this.owner = owner;
    this.goals.set([]);
    this.listing.set(false);
    this.listError.set('');
    this.clearSelection();
    this.resetDialog();
    this.saving.set(false);
    this.pendingConflict.set(false);
    this.reviewedConflict.set(false);
    this.announcement.set('');
    if (owner) this.loadList();
  }

  private current(owner: object | string | null): boolean {
    return owner !== null && !this.destroy.destroyed && this.owner === owner && this.workspaceOwner() === owner;
  }

  private read<T>(slot: ReadSlot, request: Observable<T>, next: (value: T) => void,
    error: (value: HttpErrorResponse) => void): void {
    this.cancelRead(slot);
    const owner = this.owner;
    if (!this.current(owner)) return;
    this.reads.set(slot, request.subscribe({
      next: value => { if (this.current(owner)) next(value); },
      error: value => { if (this.current(owner)) error(value); },
    }));
  }

  private cancelRead(slot: ReadSlot): void {
    this.reads.get(slot)?.unsubscribe();
    this.reads.delete(slot);
  }

  private cancelReads(): void {
    for (const subscription of this.reads.values()) subscription.unsubscribe();
    this.reads.clear();
  }

  private scheduleCalendar(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(this.onCalendarChange, calendarDelay(new Date(), this.context.timeZone === 'UTC'));
  }

  private readonly onCalendarChange = (): void => {
    const next = goalCalendar();
    const changed = next.today !== this.context.today || next.timeZone !== this.context.timeZone;
    this.context = next;
    this.calendarDay.set(next.today);
    this.scheduleCalendar();
    if (changed && this.current(this.owner)) {
      this.loadList(true);
      this.reloadSelected();
    }
  };

  protected loadList(clear = false): void {
    if (clear) this.goals.set([]);
    this.listing.set(true);
    this.listError.set('');
    this.read('list', this.api.list(this.context.timeZone), result => {
      const selected = this.selected();
      this.goals.set(result.items.map(item => selected && selected.id === item.id && selected.asOfDate === item.asOfDate &&
        BigInt(selected.version) > BigInt(item.version) ? selected : item));
      this.listing.set(false);
    }, error => {
      this.listError.set(readError(error));
      this.listing.set(false);
    });
  }

  protected select(id: string): void {
    if (this.saving() || this.dialog()) return;
    this.review.set(null);
    this.clearSelection();
    this.selectedId.set(id);
    this.reloadSelected();
  }

  private clearSelection(): void {
    this.cancelRead('detail');
    this.cancelRead('history');
    this.selectedId.set(null);
    this.selected.set(null);
    this.loadingGoal.set(false);
    this.goalError.set('');
    this.detailMissing.set(false);
    this.resetHistory();
  }

  private resetHistory(): void {
    this.cancelRead('history');
    this.entries.set([]);
    this.cursor.set(null);
    this.loadingHistory.set(false);
    this.historyError.set('');
    this.historyNotice.set('');
  }

  protected reloadSelected(historyChanged = false, autoRecovery = true): void {
    const id = this.selectedId();
    if (!id) return;
    this.cancelRead('detail');
    this.selected.set(null);
    this.loadingGoal.set(true);
    this.goalError.set('');
    this.detailMissing.set(false);
    this.resetHistory();
    if (historyChanged) this.historyNotice.set('Contribution history changed. Reloading from the first page.');
    this.read('detail', this.api.get(id, this.context.timeZone), goal => {
      this.selected.set(goal);
      this.rememberGoal(goal);
      this.loadingGoal.set(false);
      this.loadHistory(undefined, autoRecovery);
    }, error => {
      this.goalError.set(readError(error));
      this.detailMissing.set(error.status === 404);
      this.loadingGoal.set(false);
      if (error.status === 404) this.goals.update(goals => goals.filter(goal => goal.id !== id));
    });
  }

  protected nextHistory(): void {
    this.loadHistory(this.cursor() ?? undefined);
  }

  private loadHistory(cursor?: string, autoRecovery = true): void {
    const goal = this.selected();
    if (!goal || this.loadingHistory()) return;
    this.loadingHistory.set(true);
    this.historyError.set('');
    this.read('history', this.api.history(goal.id, cursor), page => {
      this.loadingHistory.set(false);
      if (page.goalVersion !== goal.version) {
        this.historyChanged(autoRecovery);
        return;
      }
      const merged = new Map((cursor ? this.entries() : []).map(entry => [entry.id, entry]));
      for (const entry of page.items) if (entry.goalId === goal.id) merged.set(entry.id, entry);
      this.entries.set([...merged.values()]);
      this.cursor.set(page.nextCursor);
      if (this.historyNotice()) this.historyNotice.set('Contribution history changed. The first page is up to date.');
    }, error => {
      this.loadingHistory.set(false);
      if (error.status === 409 && codeOf(error) === 'history_changed') this.historyChanged(autoRecovery);
      else this.historyError.set(cursor && error.status !== 429 ? 'More contributions could not be loaded. Try again.' : readError(error));
    });
  }

  private historyChanged(autoRecovery: boolean): void {
    this.resetHistory();
    if (autoRecovery) this.reloadSelected(true, false);
    else {
      this.selected.set(null);
      this.goalError.set('The goal changed again. Reload to review its current history.');
    }
  }

  private rememberGoal(goal: FinancialGoalDto): void {
    if (this.selectedId() === goal.id) this.selected.set(goal);
    this.goals.update(goals => {
      const index = goals.findIndex(item => item.id === goal.id);
      if (index < 0) return [goal, ...goals];
      return goals.map(item => item.id === goal.id ? goal : item);
    });
  }

  protected open(dialog: Dialog): void {
    if (!this.canChange()) return;
    this.resetDialog();
    this.dialog.set(dialog);
  }

  protected close(event?: Event): void {
    event?.preventDefault();
    if (!this.saving()) this.resetDialog();
  }

  private resetDialog(): void {
    this.cancelRead('review');
    this.dialog.set(null);
    this.mutationError.set('');
    this.fields.set({});
    this.review.set(null);
    this.reviewing.set(false);
    this.reviewRequired.set(false);
    this.reviewUnavailable.set(false);
  }

  protected saveGoal(dto: UpdateFinancialGoalDto): void {
    const dialog = this.dialog();
    if (this.dialogBlocked() || !dialog) return;
    const timeZone = this.context.timeZone;
    if (dialog.kind === 'newGoal') {
      this.create({ kind: 'goal', dto: { ...dto, requestId: crypto.randomUUID() }, timeZone });
    } else if (dialog.kind === 'editGoal') {
      const goal = this.selected();
      if (!goal || goal.id !== dialog.goal.id) return;
      const version = this.review()?.goal?.version ?? dialog.goal.version;
      this.mutate({ kind: 'updateGoal', goalId: goal.id }, this.api.update(goal.id, dto, version, timeZone),
        saved => this.saved(saved, 'Goal updated.'));
    }
  }

  protected saveContribution(dto: UpdateGoalContributionDto): void {
    const dialog = this.dialog();
    const goal = this.selected();
    if (this.dialogBlocked() || !goal || !dialog || !('goal' in dialog) || dialog.goal.id !== goal.id) return;
    const timeZone = this.context.timeZone;
    const version = this.review()?.goal?.version ?? dialog.goal.version;
    if (dialog.kind === 'newEntry') {
      this.create({ kind: 'contribution', goalId: goal.id, dto: { ...dto, requestId: crypto.randomUUID() }, version, timeZone });
    } else if (dialog.kind === 'editEntry') {
      this.mutate({ kind: 'updateEntry', goalId: goal.id, entryId: dialog.entry.id },
        this.api.updateContribution(goal.id, dialog.entry.id, dto, version, timeZone),
        saved => this.saved(saved.goal, 'Contribution updated.'));
    }
  }

  protected confirmDelete(): void {
    const dialog = this.dialog();
    const goal = this.selected();
    if (this.dialogBlocked() || !dialog || !goal || !('goal' in dialog) || dialog.goal.id !== goal.id) return;
    const version = this.review()?.goal?.version ?? dialog.goal.version;
    if (dialog.kind === 'deleteGoal') {
      this.mutate({ kind: 'deleteGoal', goalId: goal.id }, this.api.delete(goal.id, version), () => {
        this.clearSelection();
        this.goals.update(goals => goals.filter(item => item.id !== goal.id));
        this.resetDialog();
        this.loadList();
        this.announcement.set('Goal permanently deleted.');
        this.focusAfterDelete('#add-financial-goal', '#goal-list-title');
      });
    } else if (dialog.kind === 'deleteEntry') {
      this.mutate({ kind: 'deleteEntry', goalId: goal.id, entryId: dialog.entry.id },
        this.api.deleteContribution(goal.id, dialog.entry.id, version, this.context.timeZone), saved => {
          this.saved(saved, 'Contribution removed.');
          this.focusAfterDelete('#goal-details-title');
        });
    }
  }

  private focusAfterDelete(selector: string, fallback?: string): void {
    afterNextRender(() => {
      const target = this.document.querySelector<HTMLElement>(selector);
      if (target && !target.matches(':disabled')) target.focus();
      else if (fallback) this.document.querySelector<HTMLElement>(fallback)?.focus();
    }, { injector: this.injector });
  }

  protected retryCreation(): void {
    const operation = this.pending();
    if (this.saving() || this.pendingConflict() || !operation) return;
    if (operation.kind === 'goal' || operation.kind === 'contribution') this.create(operation);
  }

  private create(operation: GoalCreation): void {
    if (operation.kind === 'goal') {
      this.mutate(operation, this.api.create(operation.dto, operation.timeZone), goal => {
        this.selectedId.set(goal.id);
        this.saved(goal, 'Goal recorded.');
      });
    } else {
      this.mutate(operation, this.api.createContribution(operation.goalId, operation.dto, operation.version, operation.timeZone),
        result => {
          this.selectedId.set(result.goal.id);
          this.saved(result.goal, 'Savings recorded.');
        });
    }
  }

  private mutate<T>(operation: PendingGoalOperation, request: Observable<T>, success: (value: T) => void): void {
    const owner = this.owner;
    if (!this.current(owner) || this.saving()) return;
    this.cancelRead('list');
    this.cancelRead('detail');
    this.cancelRead('history');
    this.listing.set(false);
    this.loadingGoal.set(false);
    this.loadingHistory.set(false);
    this.saving.set(true);
    this.mutationError.set('');
    this.fields.set({});
    const wasPending = this.pending() === operation;
    this.recovery.remember(operation);
    this.write = request.subscribe({
      next: result => {
        if (!this.current(owner)) return;
        this.saving.set(false);
        this.recovery.clear(operation);
        this.pendingConflict.set(false);
        success(result);
      },
      error: (error: HttpErrorResponse) => {
        if (!this.current(owner)) return;
        this.saving.set(false);
        this.handleMutationError(operation, error, wasPending);
      },
    });
  }

  private saved(goal: FinancialGoalDto, message: string): void {
    const completed = goal.status === 'Completed' &&
      this.goals().some(previous => previous.id === goal.id && previous.status !== 'Completed');
    this.rememberGoal(goal);
    this.resetDialog();
    this.resetHistory();
    this.loadHistory();
    this.loadList();
    this.announcement.set(completed ? message + ' Goal completed.' : message);
  }

  private handleMutationError(operation: PendingGoalOperation, error: HttpErrorResponse, wasPending: boolean): void {
    if (error.status === 429) {
      // Rejection of a retry does not establish the outcome of an earlier request.
      if (!wasPending) this.recovery.clear(operation);
      this.mutationError.set(financialRateLimitMessage);
      return;
    }
    const code = codeOf(error);
    const creation = operation.kind === 'goal' || operation.kind === 'contribution';
    if (error.status === 409 && code === 'request_id_conflict') {
      this.pendingConflict.set(true);
      this.mutationError.set(messages.request_id_conflict!);
      return;
    }
    if (error.status === 0 || error.status >= 500) {
      this.mutationError.set(creation
        ? 'The server outcome is unknown. Retry the same creation to check it without submitting a new one.'
        : 'The server outcome is unknown. Check the current record before making another change.');
      if (!creation) this.checkWrite();
      return;
    }

    this.recovery.clear(operation);
    if ((error.status === 412 || error.status === 428 || error.status === 404) && 'goalId' in operation) {
      this.mutationError.set(error.status === 404 ? 'This record is no longer available.'
        : 'The goal changed. Review the current values before submitting again.');
      this.loadReview(operation);
      return;
    }
    if (error.status === 400 && error.error?.errors && typeof error.error.errors === 'object') {
      const matching: Record<string, string> = {};
      for (const field of ['name', 'category', 'targetAmount', 'targetDate', 'description', 'amount', 'contributionDate', 'note']) {
        if (Object.hasOwn(error.error.errors, field))
          matching[field] = field === 'contributionDate' && code === 'invalid_contribution_date'
            ? 'The date cannot be in the future.' : 'Check this value and try again.';
      }
      this.fields.set(matching);
    }
    this.mutationError.set(messages[code!] ?? (error.status === 400
      ? 'Check the form and try again.' : 'The change was not confirmed. Refresh and try again.'));
  }

  protected checkWrite(): void {
    const operation = this.pending();
    if (!operation || operation.kind === 'goal' || operation.kind === 'contribution' || this.reviewing()) return;
    this.loadReview(operation, true);
  }

  private loadReview(operation: Exclude<PendingGoalOperation, { kind: 'goal' }>, uncertain = false): void {
    this.review.set(null);
    this.reviewRequired.set(true);
    this.reviewUnavailable.set(false);
    this.reviewing.set(true);
    const id = operation.goalId;
    const entryId = 'entryId' in operation ? operation.entryId : null;
    const goal = nullableRead(this.api.get(id, this.context.timeZone));
    const entry = entryId ? nullableRead(this.api.getContribution(id, entryId)) : of(undefined);
    this.read('review', forkJoin({ goal, entry }), latest => {
      this.reviewing.set(false);
      this.review.set(latest);
      this.reviewUnavailable.set(!latest.goal || latest.entry === null);
      if (this.selectedId() === id) {
        if (latest.goal) {
          this.rememberGoal(latest.goal);
          this.resetHistory();
          this.loadHistory();
        } else {
          this.clearSelection();
        }
      }
      this.loadList();
      if (uncertain) {
        this.recovery.clear(operation);
        this.announcement.set('Current server values were reloaded. Review them before making another change.');
      }
    }, error => {
      this.reviewing.set(false);
      this.mutationError.set(readError(error));
    });
  }

  protected reloadReview(): void {
    const dialog = this.dialog();
    if (this.pending()) {
      this.checkWrite();
    } else if (dialog && 'goal' in dialog) {
      this.loadReview('entry' in dialog
        ? { kind: 'updateEntry', goalId: dialog.goal.id, entryId: dialog.entry.id }
        : { kind: 'updateGoal', goalId: dialog.goal.id });
    }
  }

  protected acceptReview(): void {
    if (this.review()?.goal && !this.reviewUnavailable() && !this.reviewing()) {
      this.reviewRequired.set(false);
      this.mutationError.set('');
    }
  }

  protected showConflictRecords(): void {
    const operation = this.pending();
    if (!this.pendingConflict() || !operation) return;
    this.resetDialog();
    this.reviewedConflict.set(true);
    this.loadList();
    if (operation.kind === 'contribution') this.select(operation.goalId);
  }

  protected dismissConflict(): void {
    const operation = this.pending();
    if (!operation || !this.canResolveConflict()) return;
    this.recovery.clear(operation);
    this.pendingConflict.set(false);
    this.reviewedConflict.set(false);
    this.announcement.set('Review finished. A new creation will use a new request ID.');
  }

}
