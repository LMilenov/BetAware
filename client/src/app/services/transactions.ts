
import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export interface Transaction {
  id: number;
  amount: number;
  currency: string;
  type: string;
  category: string;
  transactionDate: string;
  transactionDay: string | null;
  note: string | null;
  createdAt: string;
  updatedAt: string | null;
}

export interface TransactionPage {
  items: Transaction[];
  pageSize: number;
  previousCursor: string | null;
  nextCursor: string | null;
}

export interface CreateTransactionRequest {
  amount: number;
  currency?: string;
  type: string;
  category: string;
  transactionDate: string;
  timeZone: string;
  note: string | null;
}

@Injectable({
  providedIn: 'root'
})
export class TransactionsService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/Transactions`;

  getTransactions(): Observable<Transaction[]> {
    return this.http.get<Transaction[]>(this.apiUrl);
  }

  getPage(pageSize: number, category: string, cursor?: string, dates?: { startDate: string; endDate: string }): Observable<TransactionPage> {
    let params = new HttpParams().set('pageSize', pageSize);
    if (category !== 'All') {
      params = params.set('category', category);
    }
    if (dates?.startDate) {
      params = params.set('startDate', dates.startDate);
    }
    if (dates?.endDate) {
      params = params.set('endDate', dates.endDate);
    }
    if (cursor) {
      params = params.set('cursor', cursor);
    }
    return this.http.get<TransactionPage>(`${this.apiUrl}/page`, { params });
  }

  createTransaction(
    transaction: CreateTransactionRequest
  ): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(
      this.apiUrl,
      transaction
    );
  }

  updateTransaction(
    id: number,
    transaction: CreateTransactionRequest
  ): Observable<{ message: string }> {
    return this.http.put<{ message: string }>(
      `${this.apiUrl}/${id}`,
      transaction
    );
  }

  deleteTransaction(id: number): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(
      `${this.apiUrl}/${id}`
    );
  }
}
