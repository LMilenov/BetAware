import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { routes } from '../app.routes';
import { Auth } from '../services/auth';
import { environment } from '../../environments/environment';
import { stubNativeDialogs } from '../../testing/native-dialog';

describe('authenticated workspace profile navigation', () => {
  it('shares Dashboard and menu profile loading and displays successful account updates everywhere', async () => {
    const restoreDialogs = stubNativeDialogs();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-11T12:00Z'));
    const tokenKey = 'betaware_token';
    localStorage.removeItem(tokenKey);
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()],
    });
    const http = TestBed.inject(HttpTestingController);
    const auth = TestBed.inject(Auth);
    const base = environment.apiUrl;
    const profileUrl = `${base}/account/profile`;
    const initial = { displayName: 'First User', email: 'synthetic@example.test', emailVerified: true };
    try {
      auth.login({ email: initial.email, password: 'synthetic-password' }).subscribe();
      const part = (payload: object) => btoa(JSON.stringify(payload)).replace(/=/g, '');
      const token = `${part({alg:'HS512'})}.${part({exp: Date.now() / 1000 + 300})}.c2ln`;
      http.expectOne(`${base}/Account/login`).flush({ token });

      const harness = await RouterTestingHarness.create('/');
      const root = harness.routeNativeElement!;
      http.expectOne(profileUrl).flush(initial);
      for (const request of http.match(req => req.url === `${base}/Dashboard`)) {
        request.flush(null, {status: 503, statusText: 'Synthetic'});
      }
      harness.detectChanges();
      expect(root.querySelector('.user-details strong')?.textContent?.trim()).toBe('First User');
      const menu = root.querySelector<HTMLButtonElement>('[aria-label="Open navigation"]')!;
      menu.click();
      harness.detectChanges();
      root.querySelector<HTMLAnchorElement>('dialog a[href="/account"]')!.click();
      await harness.fixture.whenStable();
      http.expectOne(profileUrl).flush(initial);
      harness.detectChanges();
      await harness.fixture.whenStable();
      expect(document.activeElement?.textContent?.trim()).toBe('My Account');
      const input = root.querySelector<HTMLInputElement>('#profile-name')!;
      input.value = 'Иван Петров';
      input.dispatchEvent(new Event('input'));
      await harness.fixture.whenStable();
      root.querySelector<HTMLFormElement>('.profile-form')!.dispatchEvent(new Event('submit', { bubbles: true }));
      http.expectOne({ method: 'PUT', url: profileUrl }).flush({ ...initial, displayName: 'Иван Петров' });
      harness.detectChanges();
      expect([...root.querySelectorAll('.session-identity strong')].map(e => e.textContent?.trim())).toEqual(['Иван Петров', 'Иван Петров']);
      expect([...root.querySelectorAll('.session-avatar')].map(e => e.textContent?.trim())).toEqual(['ИП', 'ИП']);
      await harness.navigateByUrl('/');
      harness.detectChanges();
      http.expectNone(profileUrl);
      expect(root.querySelector('.user-details strong')?.textContent?.trim()).toBe('Иван Петров');
      for (const request of http.match(req => req.url === `${base}/Dashboard`)) {
        request.flush(null, {status: 503, statusText: 'Synthetic'});
      }
      http.match(req => req.url.endsWith('/financial-goals/dashboard-summary'));
      for (const request of http.match(req => req.url.endsWith('/smart-insights'))) {
        if (!request.cancelled) request.flush(null, { status: 503, statusText: 'Synthetic' });
      }
      http.verify();
    } finally {
      TestBed.resetTestingModule();
      restoreDialogs();
      vi.useRealTimers();
      localStorage.removeItem(tokenKey);
    }
  });
});
