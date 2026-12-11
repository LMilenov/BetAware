import { HttpErrorResponse } from '@angular/common/http';
import { type Provider, inject } from '@angular/core';
import { defer, of, throwError } from 'rxjs';
import {
  DEMO_WORKSPACE, WORKSPACE_ALTERNATIVES, WORKSPACE_ANALYTICS, WORKSPACE_DASHBOARD,
  WORKSPACE_INVESTMENTS, WORKSPACE_TRANSACTIONS,
} from '../workspace/workspace-data';
import { demoAnalytics } from './demo-analytics';
import { demoAlternatives, demoDashboard, demoInvestments } from './demo-financial';
import type { DemoSnapshot } from './demo-model';
import { DemoError, DemoSession } from './demo-session';
import { DemoTransactions } from './demo-transactions';

function localOperation<T>(session: DemoSession, run: (snapshot: DemoSnapshot) => T, writes = false) {
  // Capture before subscription, so a saved operation cannot later run against a replacement workspace.
  const owner = session.resume();
  return defer(() => {
    try {
      if (!owner) throw new DemoError('stale', 'The demo session is no longer active.');
      const result = run(session.requireCurrent(owner));
      if (writes) {
        const updated = session.resume();
        if (updated?.sessionId !== owner.sessionId || updated.version !== owner.version + 1) {
          throw new DemoError('stale', 'The demo session changed.');
        }
      } else {
        session.requireCurrent(owner);
      }
      return of(result);
    } catch (error) {
      if (error instanceof DemoError) {
        const status = error.code === 'stale' ? 409 : error.code === 'storage' ? 503 : 400;
        return throwError(() => new HttpErrorResponse({ status,
          error: { errors: { [error.field ?? 'demo']: [error.message] } },
        }));
      }
      if (error instanceof RangeError) {
        return throwError(() => new HttpErrorResponse({ status: 400, error: {
          errors: { dateRange: [error.message] },
        } }));
      }
      return throwError(() => error);
    }
  });
}

export function provideDemoWorkspace(root: string): Provider[] {
  return [
    { provide: DEMO_WORKSPACE, useFactory: () => {
      const session = inject(DemoSession);
      return { root, owner: session.snapshot, requestOwner: () => session.resume() };
    } },
    { provide: WORKSPACE_DASHBOARD, useFactory: () => {
      const session = inject(DemoSession);
      return { getDashboard: (years?: number, start?: string, end?: string) =>
        localOperation(session, snapshot => demoDashboard(snapshot.transactions, years, start, end)) };
    } },
    { provide: WORKSPACE_TRANSACTIONS, useFactory: () => {
      const session = inject(DemoSession);
      const transactions = inject(DemoTransactions);
      const write = (verb: string, operation: (snapshot: DemoSnapshot) => void) =>
        localOperation(session, snapshot => {
          operation(snapshot);
          return { message: `Transaction ${verb} successfully` };
        }, true);
      return {
        getPage: (size: number, category: string, cursor?: string, dates?: { startDate: string; endDate: string }) =>
          localOperation(session, snapshot => transactions.getPage(snapshot, size, category, cursor, dates)),
        createTransaction: (body: Parameters<DemoTransactions['create']>[1]) =>
          write('created', snapshot => transactions.create(snapshot, body)),
        updateTransaction: (id: number, body: Parameters<DemoTransactions['update']>[2]) =>
          write('updated', snapshot => transactions.update(snapshot, id, body)),
        deleteTransaction: (id: number) => write('deleted', snapshot => transactions.delete(snapshot, id)),
      };
    } },
    { provide: WORKSPACE_ANALYTICS, useFactory: () => {
      const session = inject(DemoSession);
      return { get: (period: Parameters<typeof demoAnalytics>[1], zone: string) =>
        localOperation(session, snapshot => demoAnalytics(snapshot.transactions, period, zone)) };
    } },
    { provide: WORKSPACE_ALTERNATIVES, useFactory: () => {
      const session = inject(DemoSession);
      return { getCatalog: () => localOperation(session, snapshot => demoAlternatives(snapshot.transactions)) };
    } },
    { provide: WORKSPACE_INVESTMENTS, useFactory: () => {
      const session = inject(DemoSession);
      return { getHorizons: () => localOperation(session, snapshot => demoInvestments(snapshot.transactions)) };
    } },
  ];
}
