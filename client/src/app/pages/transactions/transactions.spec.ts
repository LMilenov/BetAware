import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { environment } from '../../../environments/environment';
import { Transaction } from '../../services/transactions';
import { Transactions } from './transactions';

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
    return page.querySelector('form button[type="submit"]')!;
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

  beforeEach(async () => {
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
    http.expectOne({ method: 'GET', url: apiUrl }).flush([record]);
    await fixture.whenStable();
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.useRealTimers();
    http.verify();
  });

  it('identifies EUR in negative amounts, totals and the deletion confirmation', () => {
    expect(page.querySelector('tbody .amount-column')?.textContent).toContain('-25.00 EUR');
    expect(page.textContent).toContain('0.00 EUR');
    page.querySelector<HTMLButtonElement>('.delete-button')!.click();
    fixture.detectChanges();
    expect(page.querySelector('.delete-transaction-preview strong')?.textContent?.trim()).toBe('25.00 EUR');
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
      http.expectOne({ method: 'GET', url: apiUrl }).flush([record]);
    });
  }

  it.each([['0.01', 0.01], ['100000.00', 100_000]])('accepts amount boundary %s', async (input, expected) => {
    await open('create');
    enter('amount', input);
    submit();
    const request = http.expectOne({ method: 'POST', url: apiUrl });
    expect(request.request.body.amount).toBe(expected);
    request.flush({ message: 'Saved' });
    http.expectOne({ method: 'GET', url: apiUrl }).flush([record]);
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
    http.expectOne({ method: 'GET', url: apiUrl }).flush([record]);
    fixture.detectChanges();
    expect(page.querySelector('form')).toBeNull();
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
    http.expectOne({ method: 'GET', url: apiUrl }).flush([record]);
  });

  it('sorts and edits canonical days, placing undated records last in either direction', async () => {
    page.querySelector<HTMLButtonElement>('button.refresh-button')!.click();
    http.expectOne({ method: 'GET', url: apiUrl }).flush([
      { ...record, id: 21, transactionDate: '9999-12-31T23:59:59Z', transactionDay: null },
      record,
      { ...record, id: 1, transactionDate: '2026-02-15T23:45:00Z', transactionDay: '2026-02-15', note: 'Same day' },
      { ...record, id: 3, transactionDate: '2026-01-31T23:45:00Z', transactionDay: '2026-01-31' }
    ]);
    fixture.detectChanges();

    const dates = (): string[] => Array.from(page.querySelectorAll('tbody tr'),
      row => row.querySelectorAll('td')[1].textContent!.trim());
    const rows = (): HTMLTableRowElement[] => [...page.querySelectorAll<HTMLTableRowElement>('tbody tr')];
    expect(dates()).toEqual(['15 Feb 2026', '15 Feb 2026', '31 Jan 2026', 'Date unavailable']);
    expect(rows()[0].textContent).toContain('Previous note');
    enter('transaction-sort', 'date-asc');
    expect(dates()).toEqual(['31 Jan 2026', '15 Feb 2026', '15 Feb 2026', 'Date unavailable']);
    expect(rows()[1].textContent).toContain('Same day');

    rows()[0].querySelector<HTMLButtonElement>('button.edit-button')!.click();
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
    http.expectOne({ method: 'GET', url: apiUrl }).flush([record]);
  });
});
