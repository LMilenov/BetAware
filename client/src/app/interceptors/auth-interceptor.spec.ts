import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { environment } from '../../environments/environment';
import { Auth } from '../services/auth';
import { authInterceptor } from './auth-interceptor';

describe('authInterceptor', () => {
  const now = Date.UTC(2026, 0, 1);
  const apiUrl = `${environment.apiUrl}/Transactions`;
  const header = 'eyJhbGciOiJIUzUxMiJ9';
  const payload = btoa(JSON.stringify({ exp: now / 1000 + 1 })).replace(/=+$/, '');
  const token = `${header}.${payload}.dGVzdA`;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    localStorage.setItem('betaware_token', token);
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting()],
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

  it.each([
    'https://external.example.test/api/Transactions',
    environment.apiUrl + '-other/Transactions',
    environment.apiUrl + '/../external',
    environment.apiUrl + '/%2f..%2fexternal',
  ])('does not attach a bearer token to %s', url => {
    TestBed.inject(HttpClient).get(url).subscribe();
    const request = TestBed.inject(HttpTestingController).expectOne(url);
    expect(request.request.headers.has('Authorization')).toBe(false);
    request.flush({});
  });
});
