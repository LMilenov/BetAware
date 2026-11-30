import { HttpClient, HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { tap, type Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { Auth } from '../services/auth';
import { authInterceptor } from './auth-interceptor';

describe('authInterceptor', () => {
  const now = Date.UTC(2026, 0, 1);
  const apiUrl = `${environment.apiUrl}/Transactions`;
  const header = 'eyJhbGciOiJIUzUxMiJ9';
  const payload = btoa(JSON.stringify({ exp: now / 1000 + 1 })).replace(/=+$/, '');
  const token = `${header}.${payload}.dGVzdA`;
  const replacement = `${header}.${btoa(JSON.stringify({ exp: now / 1000 + 10 })).replace(/=+$/, '')}.dGVzdA`;
  const originalError = vi.fn();

  function loginWith(token: string): void {
    TestBed.inject(Auth).login({ email: 'user@example.test', password: 'test-password' }).subscribe();
    TestBed.inject(HttpTestingController).expectOne(`${environment.apiUrl}/Account/login`).flush({ token });
  }

  beforeEach(() => {
    originalError.mockReset();
    vi.useFakeTimers();
    vi.setSystemTime(now);
    localStorage.setItem('betaware_token', token);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor, (req, next) =>
          next(req).pipe(tap({ error: originalError }))])),
        provideHttpClientTesting(),
      ],
    });
  });

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    TestBed.resetTestingModule();
    vi.useRealTimers();
    localStorage.clear();
  });

  it('sends a usable token to the configured API', () => {
    TestBed.inject(HttpClient).get(apiUrl).subscribe();
    const request = TestBed.inject(HttpTestingController).expectOne(apiUrl);
    expect(request.request.headers.get('Authorization')).toBe(`Bearer ${token}`);
    request.flush({});
  });

  it('does not send an expired token even if the timer has not run', () => {
    const auth = TestBed.inject(Auth);
    expect(auth.isLoggedIn()).toBe(true);
    vi.setSystemTime(now + 1000);

    TestBed.inject(HttpClient).get(apiUrl).subscribe();
    const request = TestBed.inject(HttpTestingController).expectOne(apiUrl);
    expect(request.request.headers.has('Authorization')).toBe(false);
    expect(auth.isLoggedIn()).toBe(false);
    expect(localStorage.getItem('betaware_token')).toBeNull();
    request.flush({});
  });

  it('clears the current session, cancels its timer and propagates the original 401 without retrying', () => {
    const auth = TestBed.inject(Auth);
    const http = TestBed.inject(HttpTestingController);
    const error = vi.fn();
    const clearTimer = vi.spyOn(globalThis, 'clearTimeout');

    TestBed.inject(HttpClient).get(apiUrl).subscribe({ error });
    const request = http.expectOne(apiUrl);
    expect(request.request.headers.get('Authorization')).toBe(`Bearer ${token}`);
    request.flush({ message: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });

    expect(error).toHaveBeenCalledOnce();
    expect(error.mock.calls[0][0]).toBe(originalError.mock.calls[0][0]);
    expect(error.mock.calls[0][0]).toBeInstanceOf(HttpErrorResponse);
    expect(clearTimer).toHaveBeenCalledOnce();
    expect(auth.isLoggedIn()).toBe(false);
    expect(localStorage.getItem('betaware_token')).toBeNull();
    http.expectNone(apiUrl);
    clearTimer.mockRestore();
  });

  it.each([['different token', replacement], ['identical token', token]])(
    'preserves a newer session with a %s after an older 401', (_, newToken) => {
      const http = TestBed.inject(HttpTestingController);
      TestBed.inject(HttpClient).get(apiUrl).subscribe({ error: vi.fn() });
      const oldRequest = http.expectOne(apiUrl);
      loginWith(newToken);
      const current = TestBed.inject(Auth).getRequestSession();

      const clearTimer = vi.spyOn(globalThis, 'clearTimeout');
      oldRequest.flush(null, { status: 401, statusText: 'Unauthorized' });
      expect(clearTimer).not.toHaveBeenCalled();
      expect(TestBed.inject(Auth).getRequestSession()).toBe(current);
      expect(localStorage.getItem('betaware_token')).toBe(newToken);
      clearTimer.mockRestore();
    });

  it('preserves a token written by another tab before the storage event is handled', () => {
    const auth = TestBed.inject(Auth);
    const http = TestBed.inject(HttpTestingController);
    TestBed.inject(HttpClient).get(apiUrl).subscribe({ error: vi.fn() });
    const request = http.expectOne(apiUrl);
    localStorage.setItem('betaware_token', replacement);

    request.flush(null, { status: 401, statusText: 'Unauthorized' });
    expect(localStorage.getItem('betaware_token')).toBe(replacement);
    window.dispatchEvent(new StorageEvent('storage', {
      key: 'betaware_token', storageArea: localStorage,
    }));
    expect(auth.getToken()).toBe(replacement);
  });

  it('leaves a session established after a request without a token untouched', () => {
    localStorage.removeItem('betaware_token');
    const http = TestBed.inject(HttpTestingController);
    TestBed.inject(HttpClient).get(apiUrl).subscribe({ error: vi.fn() });
    const request = http.expectOne(apiUrl);
    expect(request.request.headers.has('Authorization')).toBe(false);
    loginWith(replacement);

    request.flush(null, { status: 401, statusText: 'Unauthorized' });
    expect(TestBed.inject(Auth).getToken()).toBe(replacement);
  });

  it.each(['login', 'register'] as const)('leaves %s HTTP 401 handling to the caller', endpoint => {
    const auth = TestBed.inject(Auth);
    const credentials = { email: 'user@example.test', password: 'test-password', displayName: 'Test' };
    const error = vi.fn();
    const response: Observable<unknown> = endpoint === 'login' ? auth.login(credentials) : auth.register(credentials);
    response.subscribe({ error });
    const request = TestBed.inject(HttpTestingController).expectOne(`${environment.apiUrl}/Account/${endpoint}`);
    expect(request.request.headers.get('Authorization')).toBe(`Bearer ${token}`);
    request.flush({ message: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });

    expect(error).toHaveBeenCalledWith(originalError.mock.calls[0][0]);
    expect(auth.getToken()).toBe(token);
    expect(localStorage.getItem('betaware_token')).toBe(token);
  });

  it.each([403, 429, 500, 0])('preserves the session and propagates status %s', status => {
    const error = vi.fn();
    TestBed.inject(HttpClient).get(apiUrl).subscribe({ error });
    const request = TestBed.inject(HttpTestingController).expectOne(apiUrl);
    if (status === 0) {
      request.error(new ProgressEvent('error'));
    } else {
      request.flush(null, { status, statusText: 'Request failed' });
    }

    expect(error).toHaveBeenCalledWith(originalError.mock.calls[0][0]);
    expect(error.mock.calls[0][0].status).toBe(status);
    expect(TestBed.inject(Auth).getToken()).toBe(token);
  });

  it.each([
    'https://external.example.test/api/Transactions',
    environment.apiUrl + '-other/Transactions',
    environment.apiUrl + '/../external',
    environment.apiUrl + '/%2f..%2fexternal',
  ])('ignores a 401 and does not attach a token to %s', url => {
    TestBed.inject(HttpClient).get(url).subscribe({ error: vi.fn() });
    const request = TestBed.inject(HttpTestingController).expectOne(url);
    expect(request.request.headers.has('Authorization')).toBe(false);
    request.flush(null, { status: 401, statusText: 'Unauthorized' });
    expect(TestBed.inject(Auth).getToken()).toBe(token);
  });
});
