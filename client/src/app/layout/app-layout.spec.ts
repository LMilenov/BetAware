import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';
import { Account, AccountProfile } from '../services/account';
import { EMPTY } from 'rxjs';
import { Auth } from '../services/auth';
import { stubNativeDialogs } from '../../testing/native-dialog';
import { AppLayout } from './app-layout';

@Component({template: '<h1>Routed page</h1>'})
class RoutedPage {}

describe('AppLayout navigation', () => {
  let fixture: ComponentFixture<AppLayout>;
  let root: HTMLElement;
  let router: Router;
  let loggedIn: ReturnType<typeof signal<boolean>>;
  let media: EventTarget;
  const profile = signal<AccountProfile | null>(null);
  let restoreDialogs: () => void;

  beforeEach(async () => {
    restoreDialogs = stubNativeDialogs();
    media = new EventTarget();
    vi.stubGlobal('matchMedia', () => media);
    loggedIn = signal(true);
    profile.set(null);
    TestBed.configureTestingModule({
      imports: [AppLayout],
      providers: [
        provideRouter(['', 'analytics', 'smart-insights', 'transactions', 'alternatives', 'investments', 'financial-goals', 'what-if', 'account', 'login'].map(path => ({
          path, component: RoutedPage
        }))),
        { provide: Auth, useValue: { isLoggedIn: loggedIn, currentSession: loggedIn, logout: () => loggedIn.set(false) } },
        { provide: Account, useValue: { currentProfile: profile, profile: () => EMPTY } }
      ]
    });
    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(AppLayout);
    root = fixture.nativeElement;
    fixture.detectChanges();
    await router.navigateByUrl('/');
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    restoreDialogs();
    vi.unstubAllGlobals();
  });

  const dialog = () => root.querySelector<HTMLDialogElement>('#mobile-navigation')!;
  const opener = () => root.querySelector<HTMLButtonElement>('button[aria-controls="mobile-navigation"]')!;
  const closer = () => dialog().querySelector<HTMLButtonElement>('button[aria-label="Close navigation"]')!;
  const open = () => {
    opener().focus();
    opener().click();
    fixture.detectChanges();
  };

  it('uses the same navigation on desktop and in the initially closed labelled drawer', () => {
    expect(dialog().open).toBe(false);
    expect(opener().getAttribute('aria-label')).toBe('Open navigation');
    expect(opener().getAttribute('aria-expanded')).toBe('false');
    const labels = (selector: string) => [...root.querySelectorAll(selector)].map(e => e.textContent?.trim());
    expect(labels('.sidebar nav a')).toEqual(['Dashboard', 'Transactions', 'Analytics', 'Smart Insights', 'Alternatives', 'Investments', 'Financial Goals', 'What If']);
    expect(labels('.sidebar nav a')).toEqual(labels('.mobile-drawer nav a'));
    expect(root.querySelector('.sidebar nav a[aria-current="page"]')?.textContent).toContain('Dashboard');
  });

  it.each(['close button', 'backdrop', 'Escape', 'breakpoint'])('closes via %s and restores the opener', method => {
    open();
    expect(dialog().open).toBe(true);
    expect(opener().getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(closer());

    if (method === 'close button') closer().click();
    if (method === 'backdrop') dialog().click();
    if (method === 'Escape') dialog().dispatchEvent(new Event('cancel', { cancelable: true }));
    if (method === 'breakpoint') media.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(dialog().open).toBe(false);
    expect(opener().getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(opener());
  });

  it('closes on selection and on route changes, and updates the page and active link', async () => {
    open();
    dialog().querySelector<HTMLAnchorElement>('a[href="/analytics"]')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(dialog().open).toBe(false);
    expect(root.querySelector('.mobile-page')?.textContent).toBe('Analytics');
    expect(dialog().querySelector('a[aria-current="page"]')?.textContent).toContain('Analytics');
    open();
    await router.navigateByUrl('/investments');
    fixture.detectChanges();
    expect(dialog().open).toBe(false);
    expect(root.querySelector('.mobile-page')?.textContent).toBe('Investments');
  });

  it('uses the brand link in the sidebar, mobile header and drawer and closes the drawer on selection', async () => {
    const brands = [...root.querySelectorAll<HTMLAnchorElement>('a[aria-label="BetAware home"]')];
    expect(brands).toHaveLength(3);
    expect(brands.every(a => a.getAttribute('href') === '/')).toBe(true);
    await router.navigateByUrl('/account');
    open();
    dialog().querySelector<HTMLAnchorElement>('a.brand')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(router.url).toBe('/');
    expect(dialog().open).toBe(false);
    expect(document.activeElement?.textContent?.trim()).toBe('Routed page');
  });

  it('reveals an opted-in heading after selecting the current page from the drawer', () => {
    const heading = root.querySelector('h1')!;
    heading.setAttribute('data-reveal-on-focus', '');
    heading.scrollIntoView = vi.fn();
    open();
    dialog().querySelector<HTMLAnchorElement>('a[href="/"]')!.click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(heading);
    expect(heading.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
  });

  it('updates both Account links with the unabridged Unicode name and decorative initials', async () => {
    const rows = [...root.querySelectorAll<HTMLAnchorElement>('.session-section a[href="/account"]')];
    expect(rows).toHaveLength(2);
    expect(root.querySelector('.sidebar nav a[href="/account"]')).toBeNull();
    expect(rows.every(row => row.querySelector('.session-avatar svg'))).toBe(true);
    const name = '  Александра ' + 'Димитрова'.repeat(7) + '  ';
    profile.set({ displayName: name, email: 'synthetic@example.test', emailVerified: false });
    fixture.detectChanges();
    for (const row of rows) {
      expect(row.querySelector('strong')?.textContent).toBe(name.trim());
      expect(row.querySelector('.session-avatar')?.textContent?.trim()).toBe('АД');
      expect(row.querySelector('.session-avatar')?.getAttribute('aria-hidden')).toBe('true');
      expect(row.querySelector('small')?.textContent).toBe('My Account');
    }
    await router.navigateByUrl('/account');
    fixture.detectChanges();
    expect(rows.every(row => row.getAttribute('aria-current') === 'page')).toBe(true);
  });

  it('closes the drawer and routes to Login when the user logs out', async () => {
    open();
    dialog().querySelector<HTMLButtonElement>('[aria-label="Account"] button')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(dialog().open).toBe(false);
    expect(loggedIn()).toBe(false);
    expect(router.url).toBe('/login');
  });
});
