import { seedDemoGoals } from './demo-goal-seed';
import { HttpClient, HttpContext } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { environment } from '../../environments/environment';
import { appConfig } from '../app.config';
import { authGuard } from '../auth.guard';
import { Account } from '../services/account';
import { Auth, SKIP_BEARER_TOKEN } from '../services/auth';
import { DemoSession } from './demo-session';
import { DEMO_STORAGE_KEY } from './demo-storage';
import { DemoTransactions } from './demo-transactions';

const makeToken = () =>
  [btoa(JSON.stringify({ alg: 'HS256' })), btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }))]
    .map(value => value.replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')).join('.') + '.c2ln';

describe('Demo network and real authentication boundary', () => {
  let http: HttpTestingController;
  let client: HttpClient;
  let session: DemoSession;
  let auth: Auth;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [appConfig.providers, provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    client = TestBed.inject(HttpClient);
    auth = TestBed.inject(Auth);
    session = preparedSession();
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('runs CRUD without HTTP, account requests or a JWT and cannot satisfy the real route guard', () => {
    const snapshot = session.start()!;
    const provider = TestBed.inject(DemoTransactions);
    const row = provider.create(snapshot, {
      amount: 10, type: 'Loss', category: 'Casino', transactionDate: '2025-01-01', timeZone: 'UTC', note: null,
    });
    expect(provider.read(session.resume()!, row.id)?.amount).toBe(10);
    provider.getPage(session.resume()!, 20, 'All');
    provider.delete(session.resume()!, row.id);
    expect(auth.getToken()).toBeNull();
    expect(localStorage.length).toBe(0);
    const result = TestBed.runInInjectionContext(() =>
      authGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot));
    expect(result).toEqual(TestBed.inject(Router).createUrlTree(['/login']));
    http.expectNone(() => true);
  });

  it('blocks API requests including account and public auth from active demo without blocking static assets', () => {
    session.start();
    const failure = vi.fn();
    client.get(environment.apiUrl + '/account/profile').subscribe({ error: failure });
    client.post(environment.apiUrl + '/account/forgot-password', {},
      { context: new HttpContext().set(SKIP_BEARER_TOKEN, true) }).subscribe({ error: failure });
    client.get(environment.apiUrl.replace(/\/api$/, '/%61pi') + '/Transactions').subscribe({ error: failure });
    client.post(environment.apiUrl + '/Account/login', {}).subscribe({ error: failure });
    expect(failure).toHaveBeenCalledTimes(4);
    for (const [error] of failure.mock.calls) expect(error.status).toBe(403);
    http.expectNone(request => request.url.includes('Transactions') || request.url.startsWith(environment.apiUrl));
    client.get('/assets/logo.svg').subscribe();
    const asset = http.expectOne('/assets/logo.svg');
    expect(asset.request.headers.has('Authorization')).toBe(false);
    asset.flush({});
  });

  it('preserves login, registration, recovery and real authenticated requests outside demo', () => {
    session.start();
    session.leaveForRegistration(session.resume()!);
    auth.register({ displayName: 'Test', email: 'account@example.test', password: 'test-password' }).subscribe();
    const register = http.expectOne(environment.apiUrl + '/Account/register');
    expect(register.request.headers.has('Authorization')).toBe(false);
    register.flush({ message: 'Accepted' });

    TestBed.inject(Account).forgotPassword('account@example.test').subscribe();
    http.expectOne(environment.apiUrl + '/account/forgot-password').flush(null);
    auth.login({ email: 'account@example.test', password: 'test-password' }).subscribe();
    const login = http.expectOne(environment.apiUrl + '/Account/login');
    expect(login.request.headers.has('Authorization')).toBe(false);
    const token = makeToken();
    login.flush({ token });

    client.get(environment.apiUrl + '/Transactions').subscribe();
    const real = http.expectOne(environment.apiUrl + '/Transactions');
    expect(real.request.headers.get('Authorization')).toBe('Bearer ' + token);
    expect(real.request.body).toBeNull();
    real.flush([]);
    expect(sessionStorage.getItem(DEMO_STORAGE_KEY)).toBeNull();
  });

  it('restores a real login from another tab, blocks the old workspace before teardown and preserves the token', () => {
    session.start();
    const token = makeToken();
    localStorage.setItem('betaware_token', token);
    window.dispatchEvent(new StorageEvent('storage', {
      key: 'betaware_token', newValue: token, storageArea: localStorage,
    }));
    expect(auth.getToken()).toBe(token);
    const blocked = vi.fn();
    client.get(environment.apiUrl + '/dashboard').subscribe({ error: blocked });
    expect(blocked).toHaveBeenCalledWith(expect.objectContaining({ status: 403 }));
    http.expectNone(environment.apiUrl + '/dashboard');

    TestBed.tick();
    expect(session.transition()).toBe('real-session');
    expect(sessionStorage.getItem(DEMO_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem('betaware_token')).toBe(token);

    const invalidate = vi.fn();
    client.get(environment.apiUrl + '/dashboard').subscribe({ error: invalidate });
    const real = http.expectOne(environment.apiUrl + '/dashboard');
    expect(real.request.headers.get('Authorization')).toBe('Bearer ' + token);
    real.flush(null, { status: 401, statusText: 'Unauthorized' });
    expect(invalidate).toHaveBeenCalledWith(expect.objectContaining({ status: 401 }));
    expect(auth.getToken()).toBeNull();
    expect(session.mode()).toBe('anonymous');
    expect(sessionStorage.getItem(DEMO_STORAGE_KEY)).toBeNull();
  });
});

function preparedSession() {
  const session = TestBed.inject(DemoSession);
  session.prepareGoals(seedDemoGoals);
  return session;
}
