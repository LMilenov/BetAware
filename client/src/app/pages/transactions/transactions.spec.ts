import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { environment } from '../../../environments/environment';
import { Transaction } from '../../services/transactions';
import { Transactions } from './transactions';
import { stubNativeDialogs } from '../../../testing/native-dialog';

describe('Transactions form', () => {
  const apiUrl = `${environment.apiUrl}/Transactions`;
  const record: Transaction = {
    id: 8, type: 'Loss', category: 'Casino', amount: 25, currency: 'EUR', note: 'Previous note',
    transactionDate: '2026-02-15T00:30:00Z', transactionDay: '2026-02-15',
    createdAt: '2026-02-15T12:30:00Z', updatedAt: null
  };
  let fixture: ComponentFixture<Transactions>;
  let page: HTMLElement;
  let http: HttpTestingController;
  let restoreDialogs: () => void;

  function field(id: string): HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement {
    return page.querySelector(`#${id}`)!;
  }

  function enter(id: string, value: string): void {
    const control = field(id);
    control.value = value;
    control.dispatchEvent(new Event(control.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    fixture.detectChanges();
  }

  function submitButton(): HTMLButtonElement {
    return page.querySelector('.transaction-modal form button[type="submit"]')!;
  }

  function submit(): void {
    submitButton().click();
    fixture.detectChanges();
  }

  async function open(mode: 'create' | 'edit'): Promise<void> {
    const selector = mode === 'create' ? 'button.add-button' : 'button.edit-button';
    page.querySelector<HTMLButtonElement>(selector)!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    if (mode === 'create') {
      enter('type', 'Loss');
      enter('category', 'Casino');
    }
  }

  function expectPage(pageSize = 20, cursor?: string, category?: string, startDate?: string, endDate?: string) {
    return http.expectOne(request => request.method === 'GET' &&
      request.url === `${apiUrl}/page` &&
      request.params.get('pageSize') === String(pageSize) &&
      request.params.get('cursor') === (cursor ?? null) &&
      request.params.get('category') === (category ?? null) &&
      request.params.get('startDate') === (startDate ?? null) &&
      request.params.get('endDate') === (endDate ?? null));
  }

  function flushPage(items: Transaction[], previousCursor: string | null = null, nextCursor: string | null = null) {
    expectPage().flush({ items, pageSize: 20, previousCursor, nextCursor });
  }

  beforeEach(async () => {
    restoreDialogs = stubNativeDialogs();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 1, 16, 12));
    TestBed.configureTestingModule({
      imports: [Transactions],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()]
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Transactions);
    page = fixture.nativeElement;
    fixture.detectChanges();
    flushPage([record]);
    await fixture.whenStable();
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    restoreDialogs();
    vi.useRealTimers();
    http.verify();
  });

  it('exposes the scrollable transaction table as a named keyboard destination', () => {
    const region = page.querySelector<HTMLElement>('.table-wrapper')!;
    expect(region.getAttribute('role')).toBe('region');
    expect(region.tabIndex).toBe(0);
    expect(page.querySelector('#' + region.getAttribute('aria-labelledby'))?.textContent?.trim())
      .toBe('All transactions');
    expect(region.querySelector('table')).not.toBeNull();
  });

  it('identifies EUR in negative amounts, totals and the deletion confirmation', () => {
    expect(page.querySelector('tbody .amount-column')?.textContent).toContain('-25.00 EUR');
    expect(page.textContent).toContain('0.00 EUR');
    page.querySelector<HTMLButtonElement>('.delete-button')!.click();
    fixture.detectChanges();
    expect(page.querySelector('.delete-transaction-preview strong')?.textContent?.trim()).toBe('25.00 EUR');
    http.expectNone(() => true);
  });

  it('presents the same record as an accessible mobile card and uses the existing edit and delete flows', async () => {
    const card = page.querySelector<HTMLElement>('.transaction-card')!;
    expect(card.textContent).toContain('Casino');
    expect(card.textContent).toContain('Loss');
    expect(card.textContent).toContain('15 Feb 2026');
    expect(card.textContent).toContain('-25.00 EUR');
    expect(card.textContent).toContain('Previous note');
    expect(card.querySelector('app-ui-icon svg')?.getAttribute('aria-hidden')).toBe('true');
    const edit = card.querySelector<HTMLButtonElement>('.edit-button')!;
    edit.focus();
    edit.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(page.querySelector<HTMLDialogElement>('.form-dialog')?.open).toBe(true);
    expect(field('amount').value).toBe('25');
    const escape = new Event('cancel', { cancelable: true });
    page.querySelector('.form-dialog')!.dispatchEvent(escape);
    fixture.detectChanges();
    expect(escape.defaultPrevented).toBe(true);
    expect(page.querySelector('.form-dialog')).toBeNull();

    card.querySelector<HTMLButtonElement>('.delete-button')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(page.querySelector<HTMLDialogElement>('.delete-dialog')?.open).toBe(true);
    expect(page.querySelector('.delete-transaction-preview')?.textContent).toContain('Loss');
    expect(page.querySelector('.page-buttons')?.textContent).toMatch(/Previous.*Next/s);
    http.expectNone(() => true);
  });

  for (const mode of ['create', 'edit'] as const) {
    it(`applies the same amount, type, category and note checks in ${mode} mode`, async () => {
      await open(mode);

      for (const amount of ['', '0', '-0.01', '0.009', '0.009999999999999999999999999999', '12.345',
        '12.340000000000000000000000000000000001', '100000.01', '1e100', 'bad']) {
        enter('amount', amount);
        submit();
        expect(page.querySelector('#amount-error')?.textContent).toContain('amount');
        http.expectNone(() => true);
      }

      enter('amount', '12.340');
      expect(page.querySelector('#amount-error')).toBeNull();
      enter('type', '');
      enter('category', '');
      enter('note', ' '.repeat(501));
      submit();
      expect(page.querySelector('#type-error')?.textContent).toContain('Select a transaction type');
      expect(page.querySelector('#category-error')?.textContent).toContain('Select a category');
      expect(page.querySelector('#note-error')?.textContent).toContain('500 characters');
      http.expectNone(() => true);

      enter('type', 'Win');
      enter('category', 'Poker');
      enter('note', 'n'.repeat(500));
      submit();
      const request = http.expectOne({
        method: mode === 'create' ? 'POST' : 'PUT',
        url: mode === 'create' ? apiUrl : `${apiUrl}/${record.id}`
      });
      expect(request.request.body).toMatchObject({
        amount: 12.34, type: 'Win', category: 'Poker', note: 'n'.repeat(500),
        transactionDate: mode === 'create' ? '2026-02-16' : '2026-02-15',
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
      });
      request.flush({ message: 'Saved' });
      flushPage([record]);
    });
  }

  it.each([['0.01', 0.01], ['100000.00', 100_000]])('accepts amount boundary %s', async (input, expected) => {
    await open('create');
    enter('amount', input);
    submit();
    const request = http.expectOne({ method: 'POST', url: apiUrl });
    expect(request.request.body.amount).toBe(expected);
    request.flush({ message: 'Saved' });
    flushPage([record]);
  });

  it('displays API errors by field, preserves data and allows a corrected edit', async () => {
    await open('edit');
    enter('amount', '15.00');
    enter('note', '  Revised note  ');
    submit();
    expect(submitButton().disabled).toBe(true);

    const url = `${apiUrl}/${record.id}`;
    http.expectOne({ method: 'PUT', url }).flush({
      errors: {
        '$.amount': ['Check this amount.'], Note: ['Check this note.'],
        TransactionDate: ['Check the transaction date.']
      }
    }, { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();
    expect(submitButton().disabled).toBe(false);
    expect(field('amount').value).toBe('15.00');
    expect(field('category').value).toBe('Casino');
    expect(field('note').value).toBe('  Revised note  ');
    expect(page.querySelector('#amount-error')?.textContent).toContain('Check this amount.');
    expect(page.querySelector('#note-error')?.textContent).toContain('Check this note.');
    expect(page.querySelector('#transactionDate-error')?.textContent).toContain('Check the transaction date.');
    expect(field('transactionDate').value).toBe('2026-02-15');

    enter('amount', '15.25');
    expect(page.querySelector('#amount-error')).toBeNull();
    expect(page.querySelector('#note-error')).not.toBeNull();
    enter('note', 'Corrected note');
    expect(page.querySelector('#note-error')).toBeNull();
    enter('transactionDate', '2026-02-14');
    expect(page.querySelector('#transactionDate-error')).toBeNull();
    submit();
    const retry = http.expectOne({ method: 'PUT', url });
    expect(retry.request.body).toMatchObject({ amount: 15.25, note: 'Corrected note', transactionDate: '2026-02-14' });
    retry.flush({ message: 'Saved' });
    flushPage([record]);
    fixture.detectChanges();
    expect(page.querySelector('.transaction-modal form')).toBeNull();
  });

  it('initializes the local day at midnight, rejects future days and sends leap days as calendar dates', async () => {
    vi.setSystemTime(new Date(2026, 0, 1, 0, 15));
    await open('create');
    expect(field('transactionDate').value).toBe('2026-01-01');
    expect(field('transactionDate').getAttribute('max')).toBe('2026-01-01');
    enter('amount', '25.00');
    enter('transactionDate', '2026-01-02');
    submit();
    expect(page.querySelector('#transactionDate-error')?.textContent).toContain('future');
    http.expectNone(() => true);

    enter('transactionDate', '2024-02-29');
    submit();
    const request = http.expectOne({ method: 'POST', url: apiUrl });
    expect(request.request.body.transactionDate).toBe('2024-02-29');
    request.flush({ message: 'Saved' });
    flushPage([record]);
  });

  it('renders server order and edits canonical days and undated records', async () => {
    navigation('Refresh').click();
    flushPage([
      record,
      { ...record, id: 1, transactionDate: '2026-02-15T23:45:00Z', transactionDay: '2026-02-15', note: 'Same day' },
      { ...record, id: 3, transactionDate: '2026-01-31T23:45:00Z', transactionDay: '2026-01-31' },
      { ...record, id: 21, transactionDate: '9999-12-31T23:59:59Z', transactionDay: null }
    ]);
    fixture.detectChanges();

    const dates = (): string[] => Array.from(page.querySelectorAll('tbody tr'),
      row => row.querySelectorAll('td')[2].textContent!.trim());
    const rows = (): HTMLTableRowElement[] => [...page.querySelectorAll<HTMLTableRowElement>('tbody tr')];
    expect(dates()).toEqual(['15 Feb 2026', '15 Feb 2026', '31 Jan 2026', 'Date unavailable']);
    expect(rows()[0].textContent).toContain('Previous note');
    rows()[2].querySelector<HTMLButtonElement>('button.edit-button')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(field('transactionDate').value).toBe('2026-01-31');
    page.querySelector<HTMLButtonElement>('section.transaction-modal button.refresh-button')!.click();
    fixture.detectChanges();

    rows()[3].querySelector<HTMLButtonElement>('button.edit-button')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(field('transactionDate').value).toBe('');
    submit();
    expect(page.querySelector('#transactionDate-error')?.textContent).toContain('select a transaction date');
    http.expectNone(() => true);
    enter('transactionDate', '2026-01-31');
    submit();
    const repair = http.expectOne({ method: 'PUT', url: `${apiUrl}/21` });
    expect(repair.request.body.transactionDate).toBe('2026-01-31');
    repair.flush({ message: 'Saved' });
    flushPage([record]);
  });
  function navigation(label: string): HTMLButtonElement {
    return [...page.querySelectorAll<HTMLButtonElement>('button')]
      .find(button => button.textContent?.trim() === label)!;
  }

  it('navigates both ways and recovers from an empty cursor page', () => {
    expect(navigation('Previous').disabled).toBe(true);
    expect(navigation('Next').disabled).toBe(true);
    navigation('Refresh').click();
    flushPage([record], null, 'next');
    fixture.detectChanges();
    navigation('Next').click();
    expectPage(20, 'next').flush({ items: [record], pageSize: 20, previousCursor: 'prev', nextCursor: null });
    fixture.detectChanges();
    expect(navigation('Next').disabled).toBe(true);
    navigation('Previous').click();
    expectPage(20, 'prev').flush({ items: [], pageSize: 20, previousCursor: null, nextCursor: null });
    flushPage([]);
    fixture.detectChanges();
    expect(page.textContent).toContain('No transactions yet');
    expect(navigation('Previous').disabled).toBe(true);
  });

  it('resets the cursor on size or category changes and cancels obsolete loads', () => {
    navigation('Refresh').click();
    flushPage([record], null, 'next');
    fixture.detectChanges();
    navigation('Next').click();
    const obsolete = expectPage(20, 'next');
    enter('transaction-page-size', '50');
    expect(obsolete.cancelled).toBe(true);
    const sized = expectPage(50);
    const casino = [...page.querySelectorAll<HTMLButtonElement>('button.filter-chip')]
      .find(button => button.textContent?.includes('Casino'))!;
    casino.click();
    expect(sized.cancelled).toBe(true);
    const pending = expectPage(50, undefined, 'Casino');
    fixture.destroy();
    expect(pending.cancelled).toBe(true);
  });

  it('recovers invalid cursors and reports a 401 without requesting the legacy list', () => {
    navigation('Refresh').click();
    flushPage([record], null, 'invalid');
    fixture.detectChanges();
    navigation('Next').click();
    expectPage(20, 'invalid').flush({ errors: { cursor: ['Invalid cursor'] } },
      { status: 400, statusText: 'Bad Request' });
    expectPage().flush(null, { status: 401, statusText: 'Unauthorized' });
    fixture.detectChanges();
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('Please log in');
    http.expectNone({ method: 'GET', url: apiUrl });
  });
  it('refreshes the first page after deleting the final displayed transaction', () => {
    page.querySelector<HTMLButtonElement>('button.delete-button')!.click();
    fixture.detectChanges();
    page.querySelector<HTMLButtonElement>('button.confirm-delete-button')!.click();
    http.expectOne({ method: 'DELETE', url: `${apiUrl}/${record.id}` }).flush({ message: 'Deleted' });
    flushPage([]);
    fixture.detectChanges();
    expect(page.textContent).toContain('No transactions yet');
  });

  it('offers a fresh retry after a page request fails', () => {
    navigation('Refresh').click();
    expectPage().flush(null, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('Unable to load transactions');
    navigation('Retry').click();
    flushPage([record]);
    fixture.detectChanges();
    expect(page.querySelector('[role="alert"]')).toBeNull();
    expect(page.querySelector('tbody')?.textContent).toContain('EUR');
  });
  it.each([
    ['2024-02-29', ''], ['', '2024-02-29'], ['2024-02-29', '2024-02-29']
  ])('passes canonical dates %s through %s to the API', (start, end) => {
    enter('transactions-start-date', start);
    enter('transactions-end-date', end);
    navigation('Apply filters').click();
    expectPage(20, undefined, undefined, start || undefined, end || undefined)
      .flush({ items: [record], pageSize: 20, previousCursor: null, nextCursor: null });
    fixture.detectChanges();
    expect(page.querySelectorAll('tbody tr')).toHaveLength(1);
  });

  it('rejects reversed dates without sending a request', () => {
    enter('transactions-start-date', '2024-03-01');
    enter('transactions-end-date', '2024-02-29');
    navigation('Apply filters').click();
    fixture.detectChanges();
    expect(page.querySelector('#transactions-date-error')?.textContent).toContain('on or after');
    http.expectNone(() => true);
  });

  it('keeps dates with category, page size and both cursors, and clears all filters without resetting size', () => {
    const start = '2024-02-29';
    const end = '2025-01-02';
    enter('transactions-start-date', start);
    enter('transactions-end-date', end);
    navigation('Apply filters').click();
    const obsolete = expectPage(20, undefined, undefined, start, end);
    const casino = [...page.querySelectorAll<HTMLButtonElement>('button.filter-chip')]
      .find(button => button.textContent?.includes('Casino'))!;
    casino.click();
    expect(obsolete.cancelled).toBe(true);
    const filtered = expectPage(20, undefined, 'Casino', start, end);
    enter('transaction-page-size', '50');
    expect(filtered.cancelled).toBe(true);
    expectPage(50, undefined, 'Casino', start, end)
      .flush({ items: [record], pageSize: 50, previousCursor: null, nextCursor: 'next' });
    fixture.detectChanges();
    navigation('Next').click();
    expectPage(50, 'next', 'Casino', start, end)
      .flush({ items: [record], pageSize: 50, previousCursor: 'previous', nextCursor: null });
    fixture.detectChanges();
    navigation('Previous').click();
    expectPage(50, 'previous', 'Casino', start, end)
      .flush({ items: [record], pageSize: 50, previousCursor: null, nextCursor: 'next' });
    fixture.detectChanges();
    navigation('Clear filters').click();
    expectPage(50).flush({ items: [], pageSize: 50, previousCursor: null, nextCursor: null });
    fixture.detectChanges();
    expect(field('transactions-start-date').value).toBe('');
    expect(field('transactions-end-date').value).toBe('');
    expect(page.textContent).toContain('No transactions yet');
    navigation('Clear filters').click();
    http.expectNone(() => true);
  });

  it('refreshes active dates after creating, editing and deleting a transaction', async () => {
    const start = '2024-02-29';
    enter('transactions-start-date', start);
    navigation('Apply filters').click();
    const refresh = (items: Transaction[]) => {
      expectPage(20, undefined, undefined, start)
        .flush({ items, pageSize: 20, previousCursor: null, nextCursor: null });
      fixture.detectChanges();
    };
    refresh([record]);
    await open('create');
    enter('amount', '25');
    submit();
    http.expectOne({ method: 'POST', url: apiUrl }).flush({ message: 'Created' });
    refresh([record]);
    await open('edit');
    enter('amount', '26');
    submit();
    http.expectOne({ method: 'PUT', url: `${apiUrl}/${record.id}` }).flush({ message: 'Updated' });
    refresh([record]);
    page.querySelector<HTMLButtonElement>('.delete-button')!.click();
    fixture.detectChanges();
    page.querySelector<HTMLButtonElement>('.confirm-delete-button')!.click();
    http.expectOne({ method: 'DELETE', url: `${apiUrl}/${record.id}` }).flush({ message: 'Deleted' });
    refresh([]);
    expect(page.textContent).toContain('No recorded wins or losses match these filters.');
  });
});
