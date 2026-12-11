import { Injectable, inject } from '@angular/core';
import type { CreateTransactionRequest, Transaction, TransactionPage } from '../services/transactions';
import { isSupportedCalendarDate } from '../utils/calendar-date';
import {
  DEMO_CATEGORIES, DEMO_TYPES, DemoCheckpoint, DemoTransaction, MAX_DEMO_RECORDS, MAX_LOCAL_ID,
  dayInZone, demoEnum,
} from './demo-model';
import { DemoError, DemoSession } from './demo-session';

type DemoWrite = Omit<CreateTransactionRequest, 'amount'> & { amount: number | string };
type DemoFields = Pick<DemoTransaction, 'amountCents' | 'type' | 'category' | 'day' | 'note' | 'timeZone'>;

function cents(amount: unknown): number | null {
  if (typeof amount !== 'number' && typeof amount !== 'string') return null;
  const value = String(amount);
  const match = /^([+-]?)([0-9]*)(?:\.([0-9]*))?(?:[eE]([+-]?[0-9]+))?$/.exec(value);
  if (!match || match[0] !== value || match[1] === '-') return null;

  const fraction = match[3] ?? '';
  const digits = (match[2] + fraction).replace(/^0+/, '');
  const significant = digits.replace(/0+$/, '');
  const exponent = Number(match[4] ?? '0');
  const shift = exponent + 2 - fraction.length + digits.length - significant.length;
  if (!significant || !Number.isSafeInteger(exponent) || shift < 0 || significant.length + shift > 8) return null;
  const result = Number(significant) * 10 ** shift;
  return result >= 1 && result <= 10_000_000 ? result : null;
}

function invalid(field: string, message: string): never {
  throw new DemoError('validation', message, field);
}

function validate(request: DemoWrite, now: Date): DemoFields {
  const amountCents = cents(request.amount);
  if (amountCents === null) invalid('amount', 'Enter an amount from 0.01 to 100000.00 in whole cents.');
  if (request.currency !== undefined &&
      (typeof request.currency !== 'string' || request.currency.trim().toUpperCase() !== 'EUR')) {
    invalid('currency', 'Only EUR is supported.');
  }
  const type = demoEnum(DEMO_TYPES, request.type);
  if (!type) invalid('type', 'Select a transaction type.');
  const category = demoEnum(DEMO_CATEGORIES, request.category);
  if (!category) invalid('category', 'Select a category.');
  const day = typeof request.transactionDate === 'string'
    ? request.transactionDate.replace(/T12:00:00(?:\.000)?Z$/, '') : '';
  if (!isSupportedCalendarDate(day)) invalid('transactionDate', 'Enter a supported transaction date.');
  const timeZone = request.timeZone === undefined ? 'UTC' : request.timeZone;
  const today = dayInZone(now, timeZone);
  if (!today) invalid('timeZone', 'Enter a supported IANA time zone.');
  if (day > today) invalid('transactionDate', 'The transaction date cannot be in the future.');
  if (request.note != null && (typeof request.note !== 'string' || request.note.length > 500)) {
    invalid('note', 'Enter a note of 500 characters or fewer.');
  }
  return { amountCents, type, category, day, timeZone, note: request.note?.trim() || null };
}

function present({ id, amountCents, type, category, day, note, createdAt, updatedAt }: DemoTransaction): Transaction {
  return { id, amount: amountCents / 100, currency: 'EUR', type, category,
    transactionDay: day, transactionDate: `${day}T12:00:00.000Z`, note, createdAt, updatedAt };
}

@Injectable({ providedIn: 'root' })
export class DemoTransactions {
  private readonly session = inject(DemoSession);

  read(expected: DemoCheckpoint, id: number): Transaction | null {
    const record = this.session.requireCurrent(expected).transactions.find(item => item.id === id);
    return record ? present(record) : null;
  }

  getPage(
    expected: DemoCheckpoint, pageSize: number, category: string, cursor?: string,
    dates?: { startDate?: string; endDate?: string },
  ): TransactionPage {
    const snapshot = this.session.requireCurrent(expected);
    if (pageSize !== 20 && pageSize !== 50 && pageSize !== 100) {
      invalid('pageSize', 'Select a page size of 20, 50, or 100.');
    }
    const selected = category === 'All' ? undefined : demoEnum(DEMO_CATEGORIES, category);
    if (category !== 'All' && !selected) invalid('category', 'Select a valid transaction category.');
    const { startDate, endDate } = dates ?? {};
    if (startDate && !isSupportedCalendarDate(startDate)) invalid('startDate', 'Enter a supported start date.');
    if (endDate && !isSupportedCalendarDate(endDate)) invalid('endDate', 'Enter a supported end date.');
    if (startDate && endDate && startDate > endDate) invalid('endDate', 'End date must be on or after start date.');

    const records = snapshot.transactions
      .filter(record => (!selected || record.category === selected) &&
        (!startDate || record.day >= startDate) && (!endDate || record.day <= endDate))
      .sort((a, b) => a.day === b.day ? b.id - a.id : a.day < b.day ? 1 : -1);
    const prefix = JSON.stringify([snapshot.sessionId, snapshot.version, pageSize, selected ?? '', startDate || '', endDate || '']) + '.';
    const offsetText = cursor?.startsWith(prefix) ? cursor.slice(prefix.length) : '';
    const requested = /^\d{1,3}$/.test(offsetText) ? Number(offsetText) : 0;
    const offset = requested < records.length && requested % pageSize === 0 ? requested : 0;
    return {
      items: records.slice(offset, offset + pageSize).map(present), pageSize,
      previousCursor: offset > 0 ? prefix + (offset - pageSize) : null,
      nextCursor: offset + pageSize < records.length ? prefix + (offset + pageSize) : null,
    };
  }

  create(expected: DemoCheckpoint, request: DemoWrite): Transaction {
    const snapshot = this.session.requireCurrent(expected);
    if (snapshot.transactions.length >= MAX_DEMO_RECORDS || snapshot.nextId > MAX_LOCAL_ID) {
      throw new DemoError('capacity', 'The demo transaction limit was reached.');
    }
    const now = new Date();
    const record: DemoTransaction = {
      ...validate(request, now), id: snapshot.nextId, createdAt: now.toISOString(), updatedAt: null,
    };
    this.session.commit(expected, [...snapshot.transactions, record], snapshot.nextId + 1);
    return present(record);
  }

  update(expected: DemoCheckpoint, id: number, request: DemoWrite): Transaction {
    const snapshot = this.session.requireCurrent(expected);
    const existing = snapshot.transactions.find(record => record.id === id);
    if (!existing) invalid('id', 'The demo transaction does not exist.');
    const now = new Date();
    const record = { ...existing, ...validate(request, now), updatedAt: now.toISOString() };
    this.session.commit(expected, snapshot.transactions.map(item => item.id === id ? record : item), snapshot.nextId);
    return present(record);
  }

  delete(expected: DemoCheckpoint, id: number): void {
    const snapshot = this.session.requireCurrent(expected);
    const records = snapshot.transactions.filter(record => record.id !== id);
    if (records.length === snapshot.transactions.length) invalid('id', 'The demo transaction does not exist.');
    this.session.commit(expected, records, snapshot.nextId);
  }
}
