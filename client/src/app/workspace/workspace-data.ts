import { InjectionToken, inject } from '@angular/core';
import { Observable, defer, filter, catchError, EMPTY, throwError } from 'rxjs';
import { AlternativesService } from '../services/alternatives';
import { AnalyticsService } from '../services/analytics';
import { Auth } from '../services/auth';
import { Dashboard } from '../services/dashboard';
import { InvestmentsService } from '../services/investments';
import { TransactionsService } from '../services/transactions';

export interface DemoWorkspace {
  root: string;
  owner(): object | null;
  requestOwner(): object | null;
}

export const DEMO_WORKSPACE = new InjectionToken<DemoWorkspace>('Demo workspace');

export function workspaceLink(workspace: DemoWorkspace | null, path = ''): string {
  return ((workspace?.root ?? '') + path) || '/';
}

function guardRealResponses() {
  const auth = inject(Auth, { optional: true });
  return <T>(source: Observable<T>): Observable<T> => defer(() => {
    const owner = auth?.currentSession?.();
    const current = () => auth?.currentSession?.() === owner;
    return source.pipe(filter(current), catchError(error => current() ? throwError(() => error) : EMPTY));
  });
}

export const WORKSPACE_DASHBOARD = new InjectionToken<Pick<Dashboard, 'getDashboard'>>('Workspace Dashboard', {
  factory: () => {
    const service = inject(Dashboard);
    const guard = guardRealResponses();
    return { getDashboard: (...args) => guard(service.getDashboard(...args)) };
  },
});

export const WORKSPACE_TRANSACTIONS = new InjectionToken<Pick<TransactionsService,
  'getPage' | 'createTransaction' | 'updateTransaction' | 'deleteTransaction'>>('Workspace Transactions', {
  factory: () => {
    const service = inject(TransactionsService);
    const guard = guardRealResponses();
    return {
      getPage: (...args) => guard(service.getPage(...args)),
      createTransaction: request => guard(service.createTransaction(request)),
      updateTransaction: (id, request) => guard(service.updateTransaction(id, request)),
      deleteTransaction: id => guard(service.deleteTransaction(id)),
    };
  },
});

export const WORKSPACE_ANALYTICS = new InjectionToken<Pick<AnalyticsService, 'get'>>('Workspace Analytics', {
  factory: () => inject(AnalyticsService),
});

export const WORKSPACE_ALTERNATIVES = new InjectionToken<Pick<AlternativesService, 'getCatalog'>>(
  'Workspace Alternatives', {
    factory: () => {
      const service = inject(AlternativesService);
      const guard = guardRealResponses();
      return { getCatalog: () => guard(service.getCatalog()) };
    },
  },
);

export const WORKSPACE_INVESTMENTS = new InjectionToken<Pick<InvestmentsService, 'getHorizons'>>(
  'Workspace Investments', {
    factory: () => {
      const service = inject(InvestmentsService);
      const guard = guardRealResponses();
      return { getHorizons: () => guard(service.getHorizons()) };
    },
  },
);
