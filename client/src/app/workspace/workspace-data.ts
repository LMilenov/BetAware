import { InjectionToken, inject } from '@angular/core';
import { Router } from '@angular/router';
import { WhatIfBaselineService } from '../services/what-if-baseline';
import { Observable, defer, filter, catchError, EMPTY, throwError } from 'rxjs';
import { AlternativesService } from '../services/alternatives';
import { AnalyticsService } from '../services/analytics';
import { Auth } from '../services/auth';
import { Dashboard } from '../services/dashboard';
import { FinancialGoalsService } from '../services/financial-goals';
import { InvestmentsService } from '../services/investments';
import { TransactionsService } from '../services/transactions';

export interface DemoWorkspace {
  root: string;
  owner(): object | null;
  requestOwner(): object | null;
  identity?(): string | null;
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

export type FinancialGoalsWorkspace = Pick<FinancialGoalsService,
  'list' | 'get' | 'create' | 'update' | 'delete' | 'history' | 'getContribution' |
  'createContribution' | 'updateContribution' | 'deleteContribution'>;

export const WORKSPACE_FINANCIAL_GOALS = new InjectionToken<FinancialGoalsWorkspace>('Workspace Financial Goals', {
  factory: () => {
    const service = inject(FinancialGoalsService);
    const guard = guardRealResponses();
    return {
      list: (...args) => guard(service.list(...args)),
      get: (...args) => guard(service.get(...args)),
      create: (...args) => guard(service.create(...args)),
      update: (...args) => guard(service.update(...args)),
      delete: (...args) => guard(service.delete(...args)),
      history: (...args) => guard(service.history(...args)),
      getContribution: (...args) => guard(service.getContribution(...args)),
      createContribution: (...args) => guard(service.createContribution(...args)),
      updateContribution: (...args) => guard(service.updateContribution(...args)),
      deleteContribution: (...args) => guard(service.deleteContribution(...args)),
    };
  },
});

export function injectWorkspaceOwner() {
  const demo = inject(DEMO_WORKSPACE, { optional: true });
  const auth = inject(Auth);
  return () => demo ? (demo.identity?.() ?? null) : auth.currentSession();
}

export const WORKSPACE_WHAT_IF_BASELINE = new InjectionToken<Pick<WhatIfBaselineService, 'get'>>('Workspace baseline', {
  factory: () => {
    const service = inject(WhatIfBaselineService);
    const guard = guardRealResponses();
    return { get: zone => guard(service.get(zone)) };
  },
});

export const WORKSPACE_GOAL_SUMMARY = new InjectionToken<Pick<FinancialGoalsService, 'summary'>>('Workspace goal summary', {
  factory: () => {
    const service = inject(FinancialGoalsService);
    const guard = guardRealResponses();
    return { summary: zone => guard(service.summary(zone)) };
  },
});

interface GoalHandoff { whatIfGoal: string; owner: object | string | null }

export function injectModelGoal() {
  const router = inject(Router, { optional: true });
  const demo = inject(DEMO_WORKSPACE, { optional: true });
  const owner = injectWorkspaceOwner();
  return (goal: string) => router?.navigateByUrl(workspaceLink(demo, '/what-if'), {
    info: { whatIfGoal: goal, owner: owner() } satisfies GoalHandoff,
  });
}

export function injectGoalHandoff() {
  const info = inject(Router, { optional: true })?.currentNavigation()?.extras.info as Partial<GoalHandoff> | undefined;
  let pending = info?.whatIfGoal ? info : undefined;
  return (owner: object | string | null) => {
    const id = pending?.owner === owner && owner ? pending?.whatIfGoal : undefined;
    pending = undefined;
    return id;
  };
}
