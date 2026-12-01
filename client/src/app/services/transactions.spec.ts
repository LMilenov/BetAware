import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../environments/environment';
import { CreateTransactionRequest, TransactionsService } from './transactions';

describe('TransactionsService', () => {
  const apiUrl = `${environment.apiUrl}/Transactions`;

  it('sends the same transaction fields for creation and update', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const service = TestBed.inject(TransactionsService);
    const http = TestBed.inject(HttpTestingController);
    const body: CreateTransactionRequest = {
      amount: 12.34, type: 'Loss', category: 'Casino', transactionDate: '2026-02-15', timeZone: 'UTC', note: null
    };

    service.createTransaction(body).subscribe();
    service.updateTransaction(42, body).subscribe();
    const create = http.expectOne({ method: 'POST', url: apiUrl });
    const update = http.expectOne({ method: 'PUT', url: `${apiUrl}/42` });
    expect(create.request.body).toEqual(body);
    expect(update.request.body).toEqual(body);
    create.flush({ message: 'Created' });
    update.flush({ message: 'Updated' });
    http.verify();
  });
});
