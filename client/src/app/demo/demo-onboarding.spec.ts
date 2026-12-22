import { seedDemoGoals } from './demo-goal-seed';
import { DOCUMENT } from '@angular/common';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubNativeDialogs } from '../../testing/native-dialog';
import { environment } from '../../environments/environment';
import { routes } from '../app.routes';
import { authInterceptor } from '../interceptors/auth-interceptor';
import { demoNetworkGuard } from './demo-network-guard';
import { DemoSession } from './demo-session';
import { DEMO_STORAGE_KEY, DemoStorage } from './demo-storage';

const tokenKey = 'betaware_token';

function jwt(expiry: number) {
  const part = (payload: object) => btoa(JSON.stringify(payload)).replace(/=/g, '');
  return `${part({ alg: 'HS512' })}.${part({ exp: expiry })}.c2ln`;
}

describe('demo onboarding through production routes', () => {
  let router: Router;
  let harness: RouterTestingHarness;
  let session: DemoSession;
  let http: HttpTestingController;
  let restoreDialogs: () => void;

  beforeEach(async () => {
    restoreDialogs = stubNativeDialogs();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-11T12:00:00Z'));
    sessionStorage.removeItem(DEMO_STORAGE_KEY);
    localStorage.removeItem(tokenKey);
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), provideHttpClient(withInterceptors([demoNetworkGuard, authInterceptor])),
        provideHttpClientTesting()],
    });
    router = TestBed.inject(Router);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    restoreDialogs();
    vi.restoreAllMocks();
    vi.useRealTimers();
    sessionStorage.removeItem(DEMO_STORAGE_KEY);
    localStorage.removeItem(tokenKey);
  });

  async function open(path: string) {
    harness = await RouterTestingHarness.create(path);
    session = preparedSession();
    await refresh();
  }

  async function refresh() {
    harness.detectChanges();
    await harness.fixture.whenStable();
    harness.detectChanges();
  }

  function button(label: string, scope: ParentNode = harness.routeNativeElement!): HTMLButtonElement {
    const found = [...scope.querySelectorAll('button')].find(item => item.textContent?.trim() === label);
    if (!found) throw new Error(`Missing button: ${label}`);
    return found;
  }

  async function enter() {
    button('Try Interactive Demo').click();
    await refresh();
    expect(router.url).toBe('/demo');
  }

  async function confirm(action: string, label: string) {
    button(action).click();
    await refresh();
    const modal = harness.routeNativeElement!.querySelector<HTMLDialogElement>('.demo-confirm')!;
    expect(modal.open).toBe(true);
    expect(modal.querySelector('[autofocus]')?.textContent?.trim()).toBe('Cancel');
    button(label, modal).click();
    await refresh();
  }

  function replaceAuth(token: string) {
    localStorage.setItem(tokenKey, token);
    const window = TestBed.inject(DOCUMENT).defaultView!;
    window.dispatchEvent(new StorageEvent('storage', { key: tokenKey, storageArea: localStorage, newValue: token }));
  }

  it('invites anonymous deep links to start a new demo without creating a snapshot', async () => {
    await open('/demo/analytics');
    expect(router.url).toBe('/login?demo=start');
    expect(session.snapshot()).toBeNull();
    expect(harness.routeNativeElement!.textContent).toContain('start a new demo');
    expect(button('Try Interactive Demo').closest('form')).toBeNull();
    http.expectNone(() => true);
  });

  it('starts exactly once without login, reaches the five pages and never authorizes My Account', async () => {
    await open('/login');
    const start = button('Try Interactive Demo');
    const engine = vi.spyOn(session, 'start');
    start.click();
    start.click();
    await refresh();
    expect(engine).toHaveBeenCalledTimes(1);
    expect(session.snapshot()?.transactions).toHaveLength(53);
    for (const [path, title] of [
      ['', 'Dashboard'], ['/transactions', 'Transactions'], ['/analytics', 'Analytics'],
      ['/alternatives', 'Explore alternatives'], ['/investments', 'Investment potential'],
    ]) {
      await harness.navigateByUrl('/demo' + path);
      await refresh();
      expect(harness.routeNativeElement!.querySelector('h1')?.textContent?.trim()).toBe(title);
      expect(harness.routeNativeElement!.textContent).toContain('fictional sample data');
      for (const link of harness.routeNativeElement!.querySelectorAll('a[href^="/"]')) {
        expect(link.getAttribute('href')).toMatch(/^\/demo(?:\/|$)/);
      }
    }
    await harness.navigateByUrl('/account');
    expect(router.url).toBe('/login');
    expect(session.snapshot()?.transactions).toHaveLength(53);
    http.expectNone(() => true);
  });

  it('groups mobile demo actions without exposing a profile or leaving a nested drawer open', async () => {
    const engine = preparedSession();
    const initial = engine.start()!;
    const empty = engine.commit(initial, [], initial.nextId);
    await open('/demo/transactions');
    const page = harness.routeNativeElement!;
    expect(page.querySelectorAll('section[aria-label="Demo Session"]')).toHaveLength(2);
    expect(page.querySelector('section[aria-label="Account"], a[href="/account"]')).toBeNull();
    const opener = page.querySelector<HTMLButtonElement>('[aria-label="Open navigation"]')!;
    opener.focus();
    opener.click();
    await refresh();
    const drawer = page.querySelector<HTMLDialogElement>('#mobile-navigation')!;
    expect(drawer.open).toBe(true);
    button('Reset Demo', drawer).click();
    await refresh();
    const confirmation = page.querySelector<HTMLDialogElement>('.demo-confirm')!;
    expect(drawer.open).toBe(false);
    expect(confirmation.open).toBe(true);
    expect(document.activeElement?.textContent?.trim()).toBe('Cancel');
    button('Cancel', confirmation).click();
    await refresh();
    expect(document.activeElement).toBe(opener);
    expect(session.snapshot()).toBe(empty);
    http.expectNone(() => true);
  });

  it('restores a valid snapshot at a requested page and rejects corrupted storage', async () => {
    preparedSession().start();
    const saved = sessionStorage.getItem(DEMO_STORAGE_KEY);
    expect(saved).toBeTruthy();
    TestBed.resetTestingModule();
    sessionStorage.setItem(DEMO_STORAGE_KEY, saved!);
    TestBed.configureTestingModule({ providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()] });
    router = TestBed.inject(Router);
    http = TestBed.inject(HttpTestingController);
    await open('/demo/investments');
    expect(router.url).toBe('/demo/investments');
    expect(session.transition()).toBe('restored');
    expect(session.snapshot()?.transactions).toHaveLength(53);

    TestBed.resetTestingModule();
    sessionStorage.setItem(DEMO_STORAGE_KEY, '{"schemaVersion":999}');
    TestBed.configureTestingModule({ providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()] });
    router = TestBed.inject(Router);
    http = TestBed.inject(HttpTestingController);
    await open('/demo/transactions');
    expect(router.url).toBe('/login?demo=start');
    expect(session.snapshot()).toBeNull();
    expect(sessionStorage.getItem(DEMO_STORAGE_KEY)).toBeNull();
  });

  it('cancels reset without changing data and resets from Dashboard to the original anchor', async () => {
    await open('/login');
    await enter();
    const original = session.snapshot()!;
    const changed = session.commit(original, [], original.nextId);
    button('Reset Demo').click();
    await refresh();
    const dialog = harness.routeNativeElement!.querySelector<HTMLDialogElement>('.demo-confirm')!;
    const cancel = button('Cancel', dialog);
    expect(cancel.hasAttribute('autofocus')).toBe(true);
    cancel.click();
    await refresh();
    expect(session.snapshot()).toBe(changed);

    await confirm('Reset Demo', 'Reset demo');
    expect(router.url).toBe('/demo');
    expect(session.snapshot()?.anchor).toBe(original.anchor);
    expect(session.snapshot()?.transactions).toEqual(original.transactions);
    expect(session.snapshot()?.version).toBeGreaterThan(changed.version);
    expect(harness.routeNativeElement!.querySelector('h1')?.textContent).toContain('Dashboard');
    expect(() => session.requireCurrent(changed)).toThrow();
  });

  it.each([
    ['Exit Demo', 'Exit demo', '/login', 'exited'],
    ['Sign In', 'Continue to sign in', '/login', 'login'],
    ['Create Account', 'Continue to registration', '/register', 'registration'],
  ])('invalidates the snapshot before %s and denies history entry', async (action, label, url, transition) => {
    preparedSession().start();
    await open('/demo/analytics');
    const saved = session.snapshot()!;
    await confirm(action, label);
    expect(router.url).toBe(url);
    expect(session.transition()).toBe(transition);
    expect(session.snapshot()).toBeNull();
    expect(sessionStorage.getItem(DEMO_STORAGE_KEY)).toBeNull();
    expect(() => session.requireCurrent(saved)).toThrow();
    await harness.navigateByUrl('/demo/analytics');
    expect(router.url).toBe('/login?demo=start');
  });

  it('blocks demo opening while login is pending and cancels that login on route destruction', async () => {
    await open('/login');
    const root = harness.routeNativeElement!;
    for (const [id, value] of [['email', 'synthetic@example.test'], ['password', 'Test-password-1!']]) {
      const field = root.querySelector<HTMLInputElement>(`#${id}`)!;
      field.value = value;
      field.dispatchEvent(new Event('input'));
    }
    await refresh();
    root.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    harness.detectChanges();
    const login = http.expectOne(`${environment.apiUrl}/Account/login`);
    expect(button('Try Interactive Demo').disabled).toBe(true);
    await harness.navigateByUrl('/register');
    expect(login.cancelled).toBe(true);
    expect(session.snapshot()).toBeNull();
  });

  it('does not redirect from demo when an old registration confirmation timer expires', async () => {
    await open('/register');
    const page = harness.routeNativeElement!;
    for (const [name, value] of Object.entries({
      displayName: 'Synthetic account', email: 'synthetic@example.test',
      password: 'Test-password-1!', confirmPassword: 'Test-password-1!',
    })) {
      const field = page.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
      field.value = value;
      field.dispatchEvent(new Event('input'));
    }
    await refresh();
    page.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    const registration = http.expectOne(`${environment.apiUrl}/Account/register`);
    vi.useRealTimers();
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(new Date('2026-12-11T12:00:00Z'));
    registration.flush({ message: 'Fixture response' });
    await harness.navigateByUrl('/login');
    await enter();
    await vi.advanceTimersByTimeAsync(1200);
    expect(router.url).toBe('/demo');
  });

  it('keeps password recovery available after an explicit demo exit', async () => {
    await open('/forgot-password');
    session.start();
    await refresh();
    expect(router.url).toBe('/forgot-password');
    expect(harness.routeNativeElement!.querySelector<HTMLButtonElement>('button[type=submit]')?.disabled).toBe(true);
    const leave = button('Leave Demo');
    leave.focus();
    leave.click();
    await refresh();
    const dialog = harness.routeNativeElement!.querySelector<HTMLDialogElement>('.account-transition')!;
    expect(dialog.open).toBe(true);
    expect(document.activeElement).toBe(button('Cancel', dialog));
    expect(dialog.querySelector('#' + dialog.getAttribute('aria-describedby'))?.textContent)
      .toContain('will not be transferred');
    const escape = new Event('cancel', { cancelable: true });
    dialog.dispatchEvent(escape);
    await refresh();
    expect(escape.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(leave);
    expect(session.snapshot()).not.toBeNull();

    leave.click();
    await refresh();
    button('Continue').click();
    await refresh();
    expect(router.url).toBe('/forgot-password');
    expect(session.snapshot()).toBeNull();
    http.expectNone(() => true);
  });

  it('preserves previous data on write-blocked reset and reports unconfirmed cleanup on Exit', async () => {
    const storage = TestBed.inject(DemoStorage);
    preparedSession().start();
    await open('/demo/analytics');
    const saved = session.snapshot();
    vi.spyOn(storage, 'save').mockReturnValue('cleanup-unconfirmed');
    await confirm('Reset Demo', 'Reset demo');
    expect(session.snapshot()).toBe(saved);
    expect(harness.routeNativeElement!.textContent).toContain('Your previous demo data has been preserved.');

    vi.spyOn(storage, 'clear').mockReturnValue('cleanup-unconfirmed');
    await confirm('Exit Demo', 'Exit demo');
    expect(router.url).toBe('/login');
    expect(harness.routeNativeElement!.textContent).toContain('prevented confirmation');
    await harness.navigateByUrl('/demo');
    expect(router.url).toBe('/login?demo=start');
  });

  it('describes memory-only writes and keeps the snapshot usable', async () => {
    vi.spyOn(TestBed.inject(DemoStorage), 'save').mockReturnValue('memory-only');
    preparedSession().start();
    await open('/demo/analytics');
    expect(harness.routeNativeElement!.textContent).toContain('Refreshing this page may reset the demo.');
    expect(session.snapshot()?.transactions).toHaveLength(53);
  });

  it('switches an active demo to the real Dashboard when Auth receives a cross-tab login', async () => {
    preparedSession().start();
    await open('/demo/analytics');
    const saved = session.snapshot()!;
    const token = jwt(Math.floor(Date.now() / 1000) + 3600);
    replaceAuth(token);
    await refresh();
    expect(router.url).toBe('/');
    expect(session.snapshot()).toBeNull();
    expect(session.transition()).toBe('real-session');
    expect(sessionStorage.getItem(DEMO_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem(tokenKey)).toBe(token);
    expect(() => session.requireCurrent(saved)).toThrow();
    const requests = http.match(() => true);
    expect(requests.map(request => request.request.url).sort()).toEqual([
      `${environment.apiUrl}/Dashboard`, `${environment.apiUrl}/account/profile`,
      `${environment.apiUrl}/financial-goals/dashboard-summary`, `${environment.apiUrl}/smart-insights`,
    ].sort());
    expect(requests.every(request => request.request.headers.get('Authorization') === `Bearer ${token}`)).toBe(true);
    for (const request of requests) request.flush({}, { status: 500, statusText: 'Fixture complete' });
  });

  it('redirects an authenticated visitor out of demo without modifying the real token', async () => {
    const token = jwt(Math.floor(Date.now() / 1000) + 3600);
    localStorage.setItem(tokenKey, token);
    await open('/demo/transactions');
    expect(router.url).toBe('/');
    expect(session.snapshot()).toBeNull();
    expect(localStorage.getItem(tokenKey)).toBe(token);
    for (const request of http.match(() => true)) request.flush({}, { status: 500, statusText: 'Fixture complete' });
  });
});

function preparedSession() {
  const session = TestBed.inject(DemoSession);
  session.prepareGoals(seedDemoGoals);
  return session;
}
