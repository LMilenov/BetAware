import { WORKSPACE_INSIGHTS } from '../insights/insights-data';
import { demoInsights } from './demo-insights';
import { HttpErrorResponse } from '@angular/common/http';
import { type Provider, inject } from '@angular/core';
import { defer, of, throwError } from 'rxjs';
import {
  DEMO_WORKSPACE, WORKSPACE_ALTERNATIVES, WORKSPACE_ANALYTICS, WORKSPACE_DASHBOARD,
  WORKSPACE_INVESTMENTS, WORKSPACE_TRANSACTIONS, WORKSPACE_FINANCIAL_GOALS,
  WORKSPACE_GOAL_SUMMARY, WORKSPACE_WHAT_IF_BASELINE,
} from '../workspace/workspace-data';
import { demoAnalytics } from './demo-analytics';
import { demoAlternatives, demoDashboard, demoInvestments } from './demo-financial';
import { dayInZone, type DemoSnapshot } from './demo-model';
import { demoGoalOperations } from './demo-goals';
import { demoWhatIfBaseline } from './demo-what-if-baseline';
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
        if (updated?.sessionId !== owner.sessionId || updated.version < owner.version || updated.version > owner.version + 1) {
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

function localGoals(session: DemoSession, zone: string | undefined, writes: boolean,
                    run: (operations: ReturnType<typeof demoGoalOperations>) => unknown) {
  return localOperation(session, snapshot =>
    run(demoGoalOperations(snapshot, data => session.commitGoals(snapshot, data), zone)), writes);
}

export function provideDemoWorkspace(root: string): Provider[] {
  return [
    { provide: WORKSPACE_INSIGHTS, useFactory: () => {
      const session = inject(DemoSession);
      return { get: (zone: string) => localOperation(session, snapshot => demoInsights(snapshot, zone)) };
    } },
    { provide: DEMO_WORKSPACE, useFactory: () => {
      const session = inject(DemoSession);
      return { root, owner: session.snapshot, requestOwner: () => session.resume(),
        identity: session.identity };
    } },
    { provide: WORKSPACE_FINANCIAL_GOALS, useFactory: () => {
      const session = inject(DemoSession);
      type Operations = ReturnType<typeof demoGoalOperations>;
      return {
        list: (zone: string) => localGoals(session, zone, false, op => op.list()),
        get: (id: string, zone: string) => localGoals(session, zone, false, op => op.get(id)),
        create: (input: Parameters<Operations['create']>[0], zone: string) =>
          localGoals(session, zone, true, op => op.create(input)),
        update: (id: string, input: Parameters<Operations['update']>[1], version: string, zone: string) =>
          localGoals(session, zone, true, op => op.update(id, input, version)),
        delete: (id: string, version: string) => localGoals(session, undefined, true, op => op.delete(id, version)),
        history: (id: string, cursor?: string) => localGoals(session, undefined, false, op => op.history(id, cursor)),
        getContribution: (id: string, entry: string) => localGoals(session, undefined, false, op => op.getContribution(id, entry)),
        createContribution: (id: string, input: Parameters<Operations['createContribution']>[1], version: string, zone: string) =>
          localGoals(session, zone, true, op => op.createContribution(id, input, version)),
        updateContribution: (id: string, entry: string, input: Parameters<Operations['updateContribution']>[2], version: string, zone: string) =>
          localGoals(session, zone, true, op => op.updateContribution(id, entry, input, version)),
        deleteContribution: (id: string, entry: string, version: string, zone: string) =>
          localGoals(session, zone, true, op => op.deleteContribution(id, entry, version)),
      };
    } },
    { provide: WORKSPACE_GOAL_SUMMARY, useFactory: () => {
      const session = inject(DemoSession);
      return { summary: (zone: string) => localGoals(session, zone, false, op => op.summary()) };
    } },
    { provide: WORKSPACE_WHAT_IF_BASELINE, useFactory: () => {
      const session = inject(DemoSession);
      return { get: (zone = 'UTC') => localOperation(session, snapshot => {
        const day = dayInZone(new Date(), zone);
        if (!day) throw new HttpErrorResponse({ status: 400, error: { code: 'invalid_time_zone' } });
        return demoWhatIfBaseline(snapshot.transactions, day);
      }) };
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
