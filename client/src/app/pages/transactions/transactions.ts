import { DEMO_WORKSPACE, WORKSPACE_TRANSACTIONS, workspaceLink } from '../../workspace/workspace-data';
import {
  Component,
  DestroyRef,
  computed,
  inject,
  OnInit,
  signal
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { NgTemplateOutlet } from '@angular/common';
import { Modal } from '../../components/modal/modal';
import { UiIcon, transactionCategoryIcon } from '../../components/ui-icon/ui-icon';
import { ToastService } from '../../services/toast';
import {
  Transaction,
  CreateTransactionRequest
} from '../../services/transactions';
import { formatCalendarDate, isSupportedCalendarDate, localCalendarDate } from '../../utils/calendar-date';
import { EUR_CODE, EurAmountPipe } from '../../utils/eur-amount.pipe';

type TransactionField = 'amount' | 'type' | 'category' | 'transactionDate' | 'timeZone' | 'note';
type TransactionFieldErrors = Partial<Record<TransactionField, string>>;
const transactionFields: TransactionField[] = ['amount', 'type', 'category', 'transactionDate', 'timeZone', 'note'];

function parseTransactionAmount(value: string): number | null {
  const match = /^([+-]?)([0-9]*)(?:\.([0-9]*))?(?:[eE]([+-]?[0-9]+))?$/.exec(value);
  if (!match || match[0] !== value || match[1] === '-') {
    return null;
  }

  const fraction = match[3] ?? '';
  const digits = (match[2] + fraction).replace(/^0+/, '');
  let significantLength = digits.length;
  while (digits[significantLength - 1] === '0') {
    significantLength--;
  }
  const exponent = Number(match[4] ?? '0');
  const shift = exponent + 2 - fraction.length + digits.length - significantLength;
  if (!significantLength || !Number.isSafeInteger(exponent) || shift < 0 || significantLength + shift > 8) {
    return null;
  }

  const cents = Number(digits.slice(0, significantLength)) * 10 ** shift;
  return cents >= 1 && cents <= 10_000_000 ? cents / 100 : null;
}

@Component({
  selector: 'app-transactions',
  imports: [EurAmountPipe, RouterLink, FormsModule, NgTemplateOutlet, UiIcon, Modal],
  templateUrl: './transactions.html',
  styleUrls: ['./transactions.css', './transaction-dialogs.css', '../date-range-controls.css']
})
export class Transactions implements OnInit {
  protected readonly demoWorkspace = inject(DEMO_WORKSPACE, { optional: true });
  protected readonly dashboardLink = workspaceLink(this.demoWorkspace);
  protected readonly currencyCode = EUR_CODE;
  private readonly transactionsService = inject(WORKSPACE_TRANSACTIONS);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toastService = inject(ToastService);

  protected readonly transactions = signal<Transaction[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal('');


  protected readonly selectedCategory = signal('All');

  private readonly destroyRef = inject(DestroyRef);
  private pageRequest?: Subscription;
  private requestedCursor?: string;
  protected readonly pageSize = signal(20);
  protected readonly previousCursor = signal<string | null>(null);
  protected readonly nextCursor = signal<string | null>(null);

  protected readonly transactionSummary = computed(() => {
    const records = this.transactions();

    const totalWon = records
      .filter(transaction => transaction.type === 'Win')
      .reduce((sum, transaction) => sum + transaction.amount, 0);

    const totalLost = records
      .filter(transaction => transaction.type === 'Loss')
      .reduce((sum, transaction) => sum + transaction.amount, 0);

    return {
      count: records.length,
      totalWon,
      totalLost,
      netResult: totalWon - totalLost
    };
  });

  protected readonly showForm = signal(false);
  protected readonly showDeleteConfirm = signal(false);
  protected readonly transactionToDelete = signal<Transaction | null>(null);
  protected readonly deleting = signal(false);
  protected readonly editingId = signal<number | null>(null);
  protected readonly saving = signal(false);
  protected readonly formError = signal('');
  protected readonly fieldErrors = signal<TransactionFieldErrors>({});

  protected amount = '';
  protected type = '';
  protected category = '';
  protected readonly today = localCalendarDate;
  protected readonly displayTransactionDay = formatCalendarDate;
  protected transactionDate = '';
  protected note = '';

  protected readonly categories = [
    { value: 'SportsBetting', label: 'Sports Betting' },
    { value: 'Casino', label: 'Casino' },
    { value: 'Slots', label: 'Slots' },
    { value: 'Poker', label: 'Poker' },
    { value: 'Other', label: 'Other' }
  ];


  ngOnInit(): void {
    this.loadTransactions();

    if (this.route.snapshot.queryParamMap.get('add') === 'true') {
      this.openForm();

      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { add: null },
        queryParamsHandling: 'merge',
        replaceUrl: true
      });
    }
  }

  protected filterStartDate = '';
  protected filterEndDate = '';
  protected readonly dateFilterError = signal('');
  protected readonly appliedDates = signal({ startDate: '', endDate: '' });

  protected applyDateFilters(): void {
    const startDate = this.filterStartDate;
    const endDate = this.filterEndDate;
    if ([startDate, endDate].some(date => date && !isSupportedCalendarDate(date))) {
      this.dateFilterError.set('Enter valid calendar dates.');
      return;
    }
    if (startDate && endDate && startDate > endDate) {
      this.dateFilterError.set('End date must be on or after start date.');
      return;
    }
    this.dateFilterError.set('');
    const current = this.appliedDates();
    if (current.startDate === startDate && current.endDate === endDate) {
      return;
    }
    this.appliedDates.set({ startDate, endDate });
    this.loadTransactions();
  }

  protected clearFilters(): void {
    const reload = this.selectedCategory() !== 'All' || !!this.appliedDates().startDate ||
      !!this.appliedDates().endDate || !!this.requestedCursor || !!this.error();
    this.filterStartDate = '';
    this.filterEndDate = '';
    this.dateFilterError.set('');
    this.appliedDates.set({ startDate: '', endDate: '' });
    this.selectedCategory.set('All');
    if (reload) {
      this.loadTransactions();
    }
  }

  protected changeCategory(category: string): void {
    this.selectedCategory.set(category);
    this.loadTransactions();
  }

  protected changePageSize(value: string): void {
    this.pageSize.set(Number(value));
    this.loadTransactions();
  }

  protected navigatePage(cursor: string | null): void {
    if (cursor && !this.loading()) {
      this.loadTransactions(cursor);
    }
  }

  protected loadTransactions(cursor?: string): void {
    if (this.destroyRef.destroyed) {
      return;
    }
    this.pageRequest?.unsubscribe();
    this.requestedCursor = cursor;
    this.loading.set(true);
    this.error.set('');
    this.transactions.set([]);
    this.previousCursor.set(null);
    this.nextCursor.set(null);

    this.pageRequest = this.transactionsService.getPage(this.pageSize(), this.selectedCategory(), cursor, this.appliedDates())
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: page => {
          if (cursor && page.items.length === 0) {
            this.loadTransactions();
            return;
          }
          this.transactions.set(page.items);
          this.previousCursor.set(page.previousCursor);
          this.nextCursor.set(page.nextCursor);
          this.loading.set(false);
        },
        error: err => {
          if (cursor && err.status === 400 && err.error?.errors?.cursor) {
            this.loadTransactions();
            return;
          }
          this.error.set(err.status === 401
            ? 'Please log in to view your transactions.'
            : 'Unable to load transactions. Please try again.');
          this.loading.set(false);
        }
      });
  }

  protected openForm(): void {
    this.clearFormErrors();
    this.editingId.set(null);

    this.amount = '';
    this.type = '';
    this.category = '';
    this.transactionDate = this.today();
    this.note = '';

    this.showForm.set(true);
  }


  protected readonly categoryIcon = transactionCategoryIcon;

  protected editTransaction(transaction: Transaction): void {
    this.clearFormErrors();
    this.editingId.set(transaction.id);

    this.amount = String(transaction.amount);
    this.type = transaction.type;
    this.category = transaction.category;
    this.transactionDate = transaction.transactionDay ?? '';
    this.note = transaction.note ?? '';

    this.showForm.set(true);
  }

  protected deleteTransaction(transaction: Transaction): void {
    this.transactionToDelete.set(transaction);
    this.showDeleteConfirm.set(true);
  }

  protected cancelDelete(): void {
    this.showDeleteConfirm.set(false);
    this.transactionToDelete.set(null);
  }

  protected confirmDelete(): void {
    const transaction = this.transactionToDelete();

    if (!transaction || this.deleting()) {
      return;
    }

    this.deleting.set(true);

    this.transactionsService.deleteTransaction(transaction.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.deleting.set(false);
        this.cancelDelete();
        this.loadTransactions();

        this.toastService.success(
          'The transaction was successfully deleted.',
          'Transaction deleted'
        );
      },
      error: (err) => {
        console.error('Failed to delete transaction:', err);
        this.deleting.set(false);
        this.cancelDelete();

        this.toastService.error(
          'Unable to delete the transaction. Please try again.',
          'Delete failed'
        );
      }
    });
  }

  protected cancelForm(): void {
    this.showForm.set(false);
    this.clearFormErrors();
  }

  protected clearFieldError(field: TransactionField): void {
    if (this.fieldErrors()[field]) {
      this.fieldErrors.update(errors => ({ ...errors, [field]: undefined }));
    }
    this.formError.set('');
  }

  protected saveTransaction(): void {
    if (this.saving()) {
      return;
    }

    this.clearFormErrors();
    const errors: TransactionFieldErrors = {};
    const amount = parseTransactionAmount(this.amount);
    if (amount === null) {
      errors.amount = this.amount
        ? 'Enter an amount from 0.01 to 100000.00 in whole cents.'
        : 'Enter a transaction amount.';
    }
    if (this.type.toLowerCase() !== 'win' && this.type.toLowerCase() !== 'loss') {
      errors.type = 'Select a transaction type.';
    }
    if (!this.categories.some(item => item.value.toLowerCase() === this.category.toLowerCase())) {
      errors.category = 'Select a category.';
    }
    if (!this.transactionDate) {
      errors.transactionDate = 'Please select a transaction date.';
    } else if (!isSupportedCalendarDate(this.transactionDate)) {
      errors.transactionDate = 'Enter a supported transaction date.';
    } else if (this.transactionDate > this.today()) {
      errors.transactionDate = 'The transaction date cannot be in the future.';
    }
    if (this.note.length > 500) {
      errors.note = 'Enter a note of 500 characters or fewer.';
    }
    if (amount === null || Object.keys(errors).length > 0) {
      this.fieldErrors.set(errors);
      return;
    }

    const request: CreateTransactionRequest = {
      amount,
      type: this.type,
      category: this.category,
      transactionDate: this.transactionDate,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      note: this.note || null
    };

    this.saving.set(true);

    const editingId = this.editingId();

    const operation = editingId !== null
      ? this.transactionsService.updateTransaction(editingId, request)
      : this.transactionsService.createTransaction(request);


    operation.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.saving.set(false);
        this.showForm.set(false);
        this.editingId.set(null);

        this.amount = '';
        this.type = '';
        this.category = '';
        this.transactionDate = '';
        this.note = '';

        this.loadTransactions();

        this.toastService.success(
          editingId !== null
            ? 'The transaction was successfully updated.'
            : 'The transaction was successfully created.',
          editingId !== null
            ? 'Transaction updated'
            : 'Transaction created'
        );
      },
      error: (err) => {
        console.error('Failed to save transaction:', err);
        this.saving.set(false);

        if (err.status === 400 && this.showValidationErrors(err.error?.errors)) {
          return;
        }

        this.toastService.error(
          err.error?.message ??
          'Unable to save the transaction. Please try again.',
          'Save failed'
        );
      }
    });

  }

  private clearFormErrors(): void {
    this.formError.set('');
    this.fieldErrors.set({});
  }

  private showValidationErrors(responseErrors: unknown): boolean {
    if (!responseErrors || typeof responseErrors !== 'object') {
      return false;
    }

    const errors: TransactionFieldErrors = {};
    for (const [key, messages] of Object.entries(responseErrors)) {
      const field = transactionFields.find(name => name.toLowerCase() === key.replace(/^\$\./, '').toLowerCase());
      if (field && Array.isArray(messages)) {
        const message = messages.find(item => typeof item === 'string' && item.trim());
        if (message) {
          errors[field] = message;
        }
      }
    }

    if (!Object.keys(errors).length) {
      this.formError.set('Check the transaction details and try again.');
    }
    this.fieldErrors.set(errors);
    return true;
  }
}
