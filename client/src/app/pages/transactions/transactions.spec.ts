import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../environments/environment';
import { Transaction } from '../../services/transactions';
import { Transactions } from './transactions';

describe('Transactions form', () => {
  const apiUrl = `${environment.apiUrl}/Transactions`;
  const record: Transaction = {
    id: 8, type: 'Loss', category: 'Casino', amount: 25, note: 'Previous note',
    transactionDate: '2026-02-15T12:00:00Z', createdAt: '2026-02-15T12:30:00Z', updatedAt: null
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

  afterEach(() => http.verify());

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
        amount: 12.34, type: 'Win', category: 'Poker', note: 'n'.repeat(500)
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
      errors: { '$.amount': ['Check this amount.'], Note: ['Check this note.'] }
    }, { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();
    expect(submitButton().disabled).toBe(false);
    expect(field('amount').value).toBe('15.00');
    expect(field('category').value).toBe('Casino');
    expect(field('note').value).toBe('  Revised note  ');
    expect(page.querySelector('#amount-error')?.textContent).toContain('Check this amount.');
    expect(page.querySelector('#note-error')?.textContent).toContain('Check this note.');

    enter('amount', '15.25');
    expect(page.querySelector('#amount-error')).toBeNull();
    expect(page.querySelector('#note-error')).not.toBeNull();
    enter('note', 'Corrected note');
    expect(page.querySelector('#note-error')).toBeNull();
    submit();
    const retry = http.expectOne({ method: 'PUT', url });
    expect(retry.request.body).toMatchObject({ amount: 15.25, note: 'Corrected note' });
    retry.flush({ message: 'Saved' });
    http.expectOne({ method: 'GET', url: apiUrl }).flush([record]);
    fixture.detectChanges();
    expect(page.querySelector('form')).toBeNull();
  });
});
