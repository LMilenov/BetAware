import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Observable, Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { Auth } from '../services/auth';
import { FinancialGoalsService } from '../services/financial-goals';
import { FinancialGoalListDto } from '../services/financial-goals.models';
import { WORKSPACE_FINANCIAL_GOALS } from './workspace-data';

describe('authenticated Financial Goals workspace', () => {
  it('drops previous-session responses and errors, even when token text is unchanged', () => {
    const session = signal<object | null>({ token: 'same' });
    const previous = new Subject<FinancialGoalListDto>();
    const current = new Subject<FinancialGoalListDto>();
    const list = vi.fn().mockReturnValueOnce(previous).mockReturnValueOnce(current);
    TestBed.configureTestingModule({ providers: [
      { provide: Auth, useValue: { currentSession: session } },
      { provide: FinancialGoalsService, useValue: { list } },
    ] });
    const workspace = TestBed.inject(WORKSPACE_FINANCIAL_GOALS);
    const old = vi.fn();
    const oldError = vi.fn();
    workspace.list('UTC').subscribe({ next: old, error: oldError });
    session.set({ token: 'same' });
    const next = vi.fn();
    workspace.list('Europe/Sofia').subscribe(next);
    previous.next({ items: [] });
    previous.error(new Error('stale'));
    current.next({ items: [] });
    current.complete();
    expect(old).not.toHaveBeenCalled();
    expect(oldError).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledExactlyOnceWith({ items: [] });
    expect(list.mock.calls).toEqual([['UTC'], ['Europe/Sofia']]);
  });

  it('passes teardown from the consumer to the authenticated HTTP stream', () => {
    const stop = vi.fn();
    TestBed.configureTestingModule({ providers: [
      { provide: Auth, useValue: { currentSession: signal({}) } },
      { provide: FinancialGoalsService, useValue: { history: () => new Observable(() => stop) } },
    ] });
    const workspace = TestBed.inject(WORKSPACE_FINANCIAL_GOALS);
    const request = workspace.history('id', 'cursor').subscribe();
    request.unsubscribe();
    expect(stop).toHaveBeenCalledTimes(1);
  });
});
