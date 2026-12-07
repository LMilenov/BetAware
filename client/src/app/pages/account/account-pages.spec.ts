import { Location } from '@angular/common';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { authInterceptor } from '../../interceptors/auth-interceptor';
import { Account } from '../../services/account';
import { Auth } from '../../services/auth';
import { AccountLinkPage } from './account-link-page';
import { MyAccount } from './my-account';

const api = `${environment.apiUrl}/account`;
const validFragment = 'userId=synthetic-id&token=token_value';
const status = (root: HTMLElement, name: string) => root.querySelector(`[role="${name}"]`)?.textContent?.trim();

function enter(root: HTMLElement, values: Record<string, string>) {
  for (const [name, value] of Object.entries(values)) {
    const input = root.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }
}

function signedToken(): string {
  const part = (value: object) => btoa(JSON.stringify(value)).replace(/=/g, '');
  return `${part({ alg: 'HS512' })}.${part({ exp: Math.floor(Date.now() / 1000) + 3600 })}.abcd`;
}

function configure(mode = 'forgot-password', fragment: string | null = null) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(),
      { provide: ActivatedRoute, useValue: { fragment: of(fragment), snapshot: { queryParams: {}, data: { mode } } } }],
  });
  return TestBed.inject(HttpTestingController);
}

function fixtureRoot<T>(fixture: ComponentFixture<T>): HTMLElement {
  fixture.detectChanges();
  return fixture.nativeElement;
}

describe('Account link pages', () => {
  afterEach(() => localStorage.removeItem('betaware_token'));

  it('validates email and shows the generic acknowledgement without attaching a session', async () => {
    localStorage.setItem('betaware_token', signedToken());
    const http = configure();
    const fixture = TestBed.createComponent(AccountLinkPage);
    const root = fixtureRoot(fixture);
    await fixture.whenStable();
    fixture.detectChanges();
    const submit = root.querySelector<HTMLButtonElement>('[type="submit"]')!;
    expect(submit.disabled).toBe(true);
    expect(root.textContent).toContain('Password recovery is available after you verify your email.');
    enter(root, { email: 'not-an-email' });
    fixture.detectChanges();
    expect(submit.disabled).toBe(true);
    enter(root, { email: 'synthetic@example.test' });
    fixture.detectChanges();
    submit.click();
    fixture.detectChanges();
    expect(submit.disabled).toBe(true);
    const request = http.expectOne(`${api}/forgot-password`);
    expect(request.request.headers.has('Authorization')).toBe(false);
    expect(request.request.body).toEqual({ email: 'synthetic@example.test' });
    request.flush({}, { status: 202, statusText: 'Accepted' });
    fixture.detectChanges();
    expect(status(root, 'status')).toBe('If an eligible account exists for this email address, you will receive instructions to reset your password.');
    expect(root.querySelector('a[aria-label="BetAware home"]')?.getAttribute('href')).toBe('/');
    http.verify();
  });

  it('shows a recovery action for missing or duplicate reset parameters', () => {
    const http = configure('reset-password', 'userId=id&token=token&token=other');
    const fixture = TestBed.createComponent(AccountLinkPage);
    const root = fixtureRoot(fixture);
    expect(status(root, 'alert')).toContain('missing or invalid');
    expect(root.querySelector('a[href="/forgot-password"]')).not.toBeNull();
    expect(root.querySelector('form')).toBeNull();
    http.verify();
  });

  it('scrubs the fragment, supports password visibility, validates matching passwords and does not sign in', async () => {
    const http = configure('reset-password', validFragment);
    const replace = vi.spyOn(TestBed.inject(Location), 'replaceState');
    const fixture = TestBed.createComponent(AccountLinkPage);
    const root = fixtureRoot(fixture);
    await fixture.whenStable();
    expect(replace).toHaveBeenCalledWith('/reset-password', '', null);
    root.querySelector<HTMLButtonElement>('.quiet')!.click();
    fixture.detectChanges();
    expect(root.querySelector<HTMLInputElement>('[name="password"]')?.type).toBe('text');
    enter(root, { password: 'New-password-2!', confirmation: 'Mismatch-2!' });
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('[type="submit"]')!.click();
    fixture.detectChanges();
    expect(status(root, 'alert')).toBe('Passwords do not match.');
    http.expectNone(`${api}/reset-password`);
    enter(root, { confirmation: 'New-password-2!' });
    root.querySelector<HTMLButtonElement>('[type="submit"]')!.click();
    const request = http.expectOne(`${api}/reset-password`);
    expect(request.request.body).toEqual({ userId: 'synthetic-id', token: 'token_value', newPassword: 'New-password-2!' });
    request.flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();
    expect(status(root, 'status')).toContain('Sign in with your new password');
    expect(TestBed.inject(Auth).isLoggedIn()).toBe(false);
    http.verify();
  });

  it('reports an invalid verification link and lets the user explicitly request a fresh one', async () => {
    const http = configure('verify-email', validFragment);
    const fixture = TestBed.createComponent(AccountLinkPage);
    const root = fixtureRoot(fixture);
    await fixture.whenStable();
    enter(root, { password: 'Synthetic-password!' });
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('[type="submit"]')!.click();
    const check = http.expectOne(`${api}/confirm-email`);
    expect(check.request.body).toEqual({ userId: 'synthetic-id', token: 'token_value', currentPassword: 'Synthetic-password!' });
    check.flush({}, { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();
    expect(status(root, 'alert')).toContain('invalid or expired');
    root.querySelector<HTMLButtonElement>('button.footer-link')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    enter(root, { email: 'synthetic@example.test' });
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('[type="submit"]')!.click();
    http.expectOne(`${api}/resend-verification`).flush(null, { status: 202, statusText: 'Accepted' });
    fixture.detectChanges();
    expect(status(root, 'status')).toContain('If the email can be verified');
    http.verify();
  });

  it('uses singular password controls and explains the verification proof', async () => {
    const http = configure('verify-email', validFragment);
    const fixture = TestBed.createComponent(AccountLinkPage);
    const root = fixtureRoot(fixture);
    await fixture.whenStable();
    const toggle = root.querySelector<HTMLButtonElement>('form .quiet')!;
    const password = root.querySelector<HTMLInputElement>('[name="password"]')!;
    expect(toggle.textContent?.trim()).toBe('Show password');
    expect(password.getAttribute('aria-describedby')).toBe('verification-requirements');
    expect(root.querySelector('#verification-requirements')?.textContent).toContain('you control the BetAware account');
    toggle.click();
    fixture.detectChanges();
    expect(toggle.textContent?.trim()).toBe('Hide password');
    expect(password.type).toBe('text');
    http.verify();
  });

  it('renders invalid reset actions as separately focusable links in order', () => {
    const http = configure('reset-password');
    const fixture = TestBed.createComponent(AccountLinkPage);
    const root = fixtureRoot(fixture);
    const links = [...root.querySelectorAll<HTMLAnchorElement>('.link-actions a')];
    expect(links.map(link => link.textContent?.trim())).toEqual(['Request a reset link', 'Back to sign in']);
    expect(links.every(link => link.tabIndex === 0)).toBe(true);
    expect(links.map(link => link.getAttribute('href'))).toEqual(['/forgot-password', '/login']);
    http.verify();
  });

  it('shows successful verification', async () => {
    const http = configure('verify-email', validFragment);
    const fixture = TestBed.createComponent(AccountLinkPage);
    const root = fixtureRoot(fixture);
    await fixture.whenStable();
    enter(root, { password: 'Synthetic-password!' });
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('[type="submit"]')!.click();
    http.expectOne(`${api}/confirm-email`).flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();
    expect(status(root, 'status')).toContain('Your email has been verified');
    http.verify();
  });
});

describe('My Account page', () => {
  const initial = { displayName: 'Synthetic name', email: 'synthetic@example.test', emailVerified: false };
  afterEach(() => localStorage.removeItem('betaware_token'));

  it('loads the profile, handles retry and synchronizes the updated name without changing the session', async () => {
    const token = signedToken();
    localStorage.setItem('betaware_token', token);
    const http = configure();
    const fixture = TestBed.createComponent(MyAccount);
    const root = fixtureRoot(fixture);
    expect(status(root, 'status')).toContain('Loading');
    http.expectOne(`${api}/profile`).flush({}, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(status(root, 'alert')).toContain('Unable to load');
    root.querySelector<HTMLButtonElement>('button')!.click();
    http.expectOne(`${api}/profile`).flush(initial);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(root.querySelector('dd')?.textContent).toBe(initial.email);
    expect(root.querySelector('input[type="email"]')).toBeNull();
    enter(root, { displayName: '<em>Synthetic</em>' });
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('.profile-form [type="submit"]')!.click();
    const request = http.expectOne(`${api}/profile`);
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({ displayName: '<em>Synthetic</em>' });
    request.flush({ ...initial, displayName: '<em>Synthetic</em>' });
    fixture.detectChanges();
    expect(status(root, 'status')).toBe('Display name updated.');
    expect(root.querySelector('em')).toBeNull();
    expect(TestBed.inject(Account).currentProfile()?.displayName).toBe('<em>Synthetic</em>');
    expect(TestBed.inject(Auth).getToken()).toBe(token);
    http.verify();
  });

  it('keeps the session after password rejection and clears it after a successful change', async () => {
    localStorage.setItem('betaware_token', signedToken());
    const http = configure();
    const auth = TestBed.inject(Auth);
    const fixture = TestBed.createComponent(MyAccount);
    const root = fixtureRoot(fixture);
    http.expectOne(`${api}/profile`).flush({ ...initial, emailVerified: true });
    fixture.detectChanges();
    await fixture.whenStable();
    enter(root, { currentPassword: 'Old-password-1!', newPassword: 'New-password-2!', confirmation: 'New-password-2!' });
    fixture.detectChanges();
    const submit = root.querySelector<HTMLButtonElement>('[aria-labelledby="change-title"] [type="submit"]')!;
    submit.click();
    fixture.detectChanges();
    expect(submit.disabled).toBe(true);
    const failed = http.expectOne(`${api}/change-password`);
    expect(failed.request.headers.has('Authorization')).toBe(true);
    failed.flush({}, { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();
    expect(status(root, 'alert')).toContain('Unable to change');
    expect(auth.isLoggedIn()).toBe(true);
    submit.click();
    http.expectOne(`${api}/change-password`).flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();
    expect(auth.isLoggedIn()).toBe(false);
    expect(localStorage.getItem('betaware_token')).toBeNull();
    http.verify();
  });
});
