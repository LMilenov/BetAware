import { seedDemoGoals } from './demo-goal-seed';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Alternatives } from '../pages/alternatives/alternatives';
import { Analytics } from '../pages/analytics/analytics';
import { Dashboard } from '../pages/dashboard/dashboard';
import { Investments } from '../pages/investments/investments';
import { Transactions } from '../pages/transactions/transactions';
import { authInterceptor } from '../interceptors/auth-interceptor';
import { Auth } from '../services/auth';
import {
  WORKSPACE_ALTERNATIVES, WORKSPACE_ANALYTICS, WORKSPACE_DASHBOARD,
  WORKSPACE_INVESTMENTS, WORKSPACE_TRANSACTIONS,
} from '../workspace/workspace-data';
import { demoNetworkGuard } from './demo-network-guard';
import { DemoSession } from './demo-session';
import { DEMO_STORAGE_KEY, DemoStorage } from './demo-storage';
import { provideDemoWorkspace } from './demo-workspace-providers';
import { environment } from '../../environments/environment';

const write = { amount: 25.75, type: 'Loss', category: 'Other', timeZone: 'UTC',
  transactionDate: '2026-12-09', note: 'Local integration fixture' };

describe('demo workspace providers', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-11T12:00:00Z'));
    sessionStorage.clear();
    localStorage.removeItem('betaware_token');
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(withInterceptors([demoNetworkGuard, authInterceptor])),
        provideHttpClientTesting(), ...provideDemoWorkspace('/isolated-demo')],
    });
    preparedSession().start();
  });

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    sessionStorage.clear();
    localStorage.removeItem('betaware_token');
    vi.useRealTimers();
  });

  it('renders all five real components without requesting the API or the account profile', async () => {
    for (const [component, content] of [
      [Dashboard, 'Dashboard'], [Transactions, '20 records on this page'], [Analytics, 'Smart Insights'],
      [Alternatives, 'Gym membership'], [Investments, 'Global ETF'],
    ] as const) {
      const fixture = TestBed.createComponent<unknown>(component);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      const page: HTMLElement = fixture.nativeElement;
      expect(page.textContent).toContain(content);
      fixture.destroy();
    }
  });

  it('updates all reports after create, update and delete without changing old results', async () => {
    const transactions = TestBed.inject(WORKSPACE_TRANSACTIONS);
    const dashboard = TestBed.inject(WORKSPACE_DASHBOARD);
    const analytics = TestBed.inject(WORKSPACE_ANALYTICS);
    const alternatives = TestBed.inject(WORKSPACE_ALTERNATIVES);
    const investments = TestBed.inject(WORKSPACE_INVESTMENTS);
    const before = await firstValueFrom(dashboard.getDashboard());
    const page = await firstValueFrom(transactions.getPage(20, 'All'));
    await firstValueFrom(transactions.createTransaction(write));
    expect(before.totalLost).toBe(1911.5);
    expect((await firstValueFrom(alternatives.getCatalog())).totalLost).toBe(1937.25);
    expect((await firstValueFrom(investments.getHorizons())).budget).toBe('1,937.25');
    const period = { startDate: '2026-12-09', endDate: '2026-12-09' };
    expect((await firstValueFrom(analytics.get(period, 'UTC'))).summary.totalLosses).toBe('71.50');
    const fresh = await firstValueFrom(transactions.getPage(20, 'All', page.nextCursor!));
    expect(fresh.previousCursor).toBeNull();
    const created = fresh.items.find(row => row.note === write.note)!;
    await firstValueFrom(transactions.updateTransaction(created.id, { ...write, type: 'Win' }));
    expect((await firstValueFrom(dashboard.getDashboard(1, period.startDate, period.endDate))).totalWon).toBe(25.75);
    await firstValueFrom(transactions.deleteTransaction(created.id));
    expect(await firstValueFrom(dashboard.getDashboard())).toEqual(before);
  });

  it('discards unsent operations after a mutation, reset, exit or real-session priority', async () => {
    const session = preparedSession();
    const dashboard = TestBed.inject(WORKSPACE_DASHBOARD);
    const transactions = TestBed.inject(WORKSPACE_TRANSACTIONS);
    const oldRead = dashboard.getDashboard();
    const oldWrite = transactions.createTransaction(write);
    await firstValueFrom(transactions.createTransaction(write));
    await expect(firstValueFrom(oldRead)).rejects.toMatchObject({ status: 409 });
    await expect(firstValueFrom(oldWrite)).rejects.toMatchObject({ status: 409 });
    const beforeReset = dashboard.getDashboard();
    session.reset(session.snapshot()!);
    await expect(firstValueFrom(beforeReset)).rejects.toMatchObject({ status: 409 });
    const beforeExit = dashboard.getDashboard();
    session.exit(session.snapshot()!);
    session.start();
    await expect(firstValueFrom(beforeExit)).rejects.toMatchObject({ status: 409 });
    const beforeLogin = dashboard.getDashboard();
    // In production the Stage 2 network guard blocks API requests while demo is active.
    session.exit(session.snapshot()!);
    const auth = TestBed.inject(Auth);
    const login = firstValueFrom(auth.login({ email: 'synthetic@example.test', password: 'synthetic' }));
    const encoded = (data: object) => btoa(JSON.stringify(data)).replace(/=/g, '');
    const header = encoded({ alg: 'HS512' });
    const claims = encoded({ exp: Date.now() / 1000 + 300 });
    TestBed.inject(HttpTestingController).expectOne(`${environment.apiUrl}/Account/login`)
      .flush({ token: `${header}.${claims}.c2ln` });
    await login;
    expect(session.start()).toBeNull();
    await expect(firstValueFrom(beforeLogin)).rejects.toMatchObject({ status: 409 });
  });

  it('rejects validation and blocked storage writes without changing the prior snapshot', async () => {
    const session = preparedSession();
    const before = session.snapshot();
    const transactions = TestBed.inject(WORKSPACE_TRANSACTIONS);
    await expect(firstValueFrom(transactions.createTransaction({ ...write, amount: .001 })))
      .rejects.toMatchObject({ status: 400, error: { errors: { amount: expect.any(Array) } } });
    const spy = vi.spyOn(TestBed.inject(DemoStorage), 'save').mockReturnValue('cleanup-unconfirmed');
    try {
      await expect(firstValueFrom(transactions.createTransaction(write))).rejects.toMatchObject({ status: 503 });
      expect(session.snapshot()).toBe(before);
      expect(session.persistence()).toBe('write-blocked');
      expect(sessionStorage.getItem(DEMO_STORAGE_KEY)).toContain('"version":1');
    } finally {
      spy.mockRestore();
    }
  });
});

function preparedSession() {
  const session = TestBed.inject(DemoSession);
  session.prepareGoals(seedDemoGoals);
  return session;
}
