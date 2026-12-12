import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { environment } from '../../environments/environment';
import { authGuard } from '../auth.guard';
import { authInterceptor } from '../interceptors/auth-interceptor';
import { AppLayout } from '../layout/app-layout';
import { Auth } from './auth';

const key = 'betaware_token';
const now = Date.UTC(2026, 0, 1);
const exp = now / 1000;

function segment(json: string): string {
  const bytes = new TextEncoder().encode(json);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function jwt(payload: string): string {
  return `${segment('{"alg":"HS512"}')}.${segment(payload)}.dGVzdA`;
}

function expiresAfter(seconds: number): string {
  return jwt(JSON.stringify({ exp: exp + seconds, fullName: 'Ива 😀' }));
}

@Component({ template: '' })
class TestPage {}

describe('Auth', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(now);
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    vi.useRealTimers();
    localStorage.clear();
  });

  it('restores a valid Base64URL token with a UTF-8 payload', () => {
    const token = expiresAfter(60);
    localStorage.setItem(key, token);
    const auth = TestBed.inject(Auth);
    expect(auth.isLoggedIn()).toBe(true);
    expect(auth.getToken()).toBe(token);
  });

  it.each([
    null,
    'malformed',
    'e30.@@.c2ln',
    jwt('not JSON'),
    jwt('{}'),
    jwt('{"exp":"9999999999"}'),
    jwt('{"exp":1e999}'),
    expiresAfter(-1),
    expiresAfter(0),
  ])('clears unusable stored token %s', token => {
    if (token !== null) {
      localStorage.setItem(key, token);
    }

    const auth = TestBed.inject(Auth);
    expect(auth.isLoggedIn()).toBe(false);
    expect(auth.getToken()).toBeNull();
    expect(localStorage.getItem(key)).toBeNull();
  });

  it('logs out automatically at the exact expiration boundary', () => {
    localStorage.setItem(key, expiresAfter(1));
    const auth = TestBed.inject(Auth);
    vi.advanceTimersByTime(999);
    expect(auth.isLoggedIn()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(auth.isLoggedIn()).toBe(false);
    expect(localStorage.getItem(key)).toBeNull();
  });

  it('rechecks expiration on returning to a visible tab before a delayed timer fires', () => {
    localStorage.setItem(key, expiresAfter(1));
    const auth = TestBed.inject(Auth);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    vi.setSystemTime(now + 1001);
    expect(auth.isLoggedIn()).toBe(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(auth.isLoggedIn()).toBe(false);
    expect(localStorage.getItem(key)).toBeNull();
  });

  it('handles expirations beyond the maximum timer delay without logging out early', () => {
    const seconds = 30 * 24 * 60 * 60;
    const token = expiresAfter(seconds);
    localStorage.setItem(key, token);
    const auth = TestBed.inject(Auth);
    vi.advanceTimersByTime(2_147_483_647);
    expect(auth.getToken()).toBe(token);
    vi.advanceTimersByTime(seconds * 1000 - 2_147_483_647);
    expect(auth.isLoggedIn()).toBe(false);
  });

  it('cancels the timer and clears storage on manual logout', () => {
    localStorage.setItem(key, expiresAfter(10));
    const auth = TestBed.inject(Auth);
    const clear = vi.spyOn(globalThis, 'clearTimeout');
    auth.logout();
    expect(clear).toHaveBeenCalled();
    expect(auth.getToken()).toBeNull();
    expect(localStorage.getItem(key)).toBeNull();
  });

  it('clears the in-memory session when storage is cleared in another tab', () => {
    localStorage.setItem(key, expiresAfter(10));
    const auth = TestBed.inject(Auth);
    localStorage.removeItem(key);
    window.dispatchEvent(new StorageEvent('storage', { storageArea: localStorage, key }));
    expect(auth.isLoggedIn()).toBe(false);
    expect(auth.getToken()).toBeNull();
  });

  it('replaces an existing session without letting its previous timer clear the new token', () => {
    localStorage.setItem(key, expiresAfter(1));
    const schedule = vi.spyOn(globalThis, 'setTimeout');
    const auth = TestBed.inject(Auth);
    const oldCallback = schedule.mock.calls.find(([, delay]) => delay === 1000)?.[0];
    const replacement = expiresAfter(10);
    const http = TestBed.inject(HttpTestingController);
    auth.login({ email: 'user@example.test', password: 'test-password' }).subscribe();
    http.expectOne(`${environment.apiUrl}/Account/login`).flush({ token: replacement });

    expect(oldCallback).toBeTypeOf('function');
    vi.setSystemTime(now + 1000);
    if (typeof oldCallback === 'function') {
      oldCallback();
    }
    expect(auth.getToken()).toBe(replacement);
    expect(localStorage.getItem(key)).toBe(replacement);
    auth.logout();
    http.verify();
  });

  it('rejects an unusable login response before the success handler runs', () => {
    const auth = TestBed.inject(Auth);
    const http = TestBed.inject(HttpTestingController);
    const next = vi.fn();
    const error = vi.fn();
    auth.login({ email: 'user@example.test', password: 'test-password' }).subscribe({ next, error });
    http.expectOne(`${environment.apiUrl}/Account/login`).flush({ token: expiresAfter(0) });
    expect(next).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledOnce();
    expect(auth.isLoggedIn()).toBe(false);
    expect(localStorage.getItem(key)).toBeNull();
    http.verify();
  });
});

describe('Auth routing', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(now);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'login', component: TestPage },
          { path: 'register', component: TestPage },
          {
            path: 'account', component: AppLayout, canActivate: [authGuard], canActivateChild: [authGuard],
            children: [{ path: 'details', component: TestPage }],
          },
        ]),
      ],
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    vi.useRealTimers();
    localStorage.clear();
  });

  it('guards child routes and leaves public routes accessible', async () => {
    const harness = await RouterTestingHarness.create('/account/details');
    const router = TestBed.inject(Router);
    expect(router.url).toBe('/login');
    await harness.navigateByUrl('/register');
    expect(router.url).toBe('/register');
  });

  it('keeps the protected route when another tab stored a newer token before a delayed 401', async () => {
    localStorage.setItem(key, expiresAfter(10));
    const harness = await RouterTestingHarness.create('/account/details');
    const auth = TestBed.inject(Auth);
    const http = TestBed.inject(HttpTestingController);
    const newer = expiresAfter(60);
    TestBed.inject(HttpClient).get(`${environment.apiUrl}/account/details`).subscribe({ error: vi.fn() });
    const request = http.expectOne(`${environment.apiUrl}/account/details`);
    localStorage.setItem(key, newer);
    request.flush(null, { status: 401, statusText: 'Unauthorized' });

    harness.detectChanges();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/account/details');
    expect(auth.getToken()).toBe(newer);
    for (const profile of http.match(`${environment.apiUrl}/account/profile`)) {
      if (!profile.cancelled) profile.flush({ displayName: "Synthetic profile", email: "", emailVerified: false });
    }
    http.verify();
  });

  it('redirects an open protected layout to login on expiration', async () => {
    localStorage.setItem(key, expiresAfter(1));
    const harness = await RouterTestingHarness.create('/account/details');
    const router = TestBed.inject(Router);
    expect(router.url).toBe('/account/details');

    vi.advanceTimersByTime(1000);
    harness.detectChanges();
    await harness.fixture.whenStable();
    expect(router.url).toBe('/login');
  });

  it.each([false, true])('redirects only once for concurrent 401 responses (expired first: %s)',
    async expiresFirst => {
      localStorage.setItem(key, expiresAfter(1));
      const harness = await RouterTestingHarness.create('/account/details');
      const router = TestBed.inject(Router);
      const navigate = vi.spyOn(router, 'navigateByUrl');
      const auth = TestBed.inject(Auth);
      const removeToken = vi.spyOn(Storage.prototype, 'removeItem');
      const http = TestBed.inject(HttpTestingController);
      const client = TestBed.inject(HttpClient);
      const apiUrl = `${environment.apiUrl}/Transactions`;
      const firstError = vi.fn();
      const secondError = vi.fn();
      client.get(apiUrl).subscribe({ error: firstError });
      client.get(apiUrl).subscribe({ error: secondError });
      const requests = http.match(apiUrl);
      expect(requests).toHaveLength(2);

      if (expiresFirst) {
        vi.advanceTimersByTime(1000);
        harness.detectChanges();
        await harness.fixture.whenStable();
        expect(router.url).toBe('/login');
      }

      for (const request of requests) {
        request.flush(null, { status: 401, statusText: 'Unauthorized' });
      }
      harness.detectChanges();
      await harness.fixture.whenStable();

      expect(router.url).toBe('/login');
      expect(navigate).toHaveBeenCalledExactlyOnceWith('/login', { replaceUrl: true });
      expect(auth.isLoggedIn()).toBe(false);
      expect(removeToken).toHaveBeenCalledExactlyOnceWith(key);
      expect(localStorage.getItem(key)).toBeNull();
      expect(firstError).toHaveBeenCalledOnce();
      expect(secondError).toHaveBeenCalledOnce();
      for (const profile of http.match(`${environment.apiUrl}/account/profile`)) {
      if (!profile.cancelled) profile.flush({ displayName: "Synthetic profile", email: "", emailVerified: false });
    }
    http.verify();
    });
});
