import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';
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
  let restoreDialogs: () => void;

  beforeEach(async () => {
    restoreDialogs = stubNativeDialogs();
    media = new EventTarget();
    vi.stubGlobal('matchMedia', () => media);
    loggedIn = signal(true);
    TestBed.configureTestingModule({
      imports: [AppLayout],
      providers: [
        provideRouter(['', 'transactions', 'alternatives', 'investments', 'login'].map(path => ({
          path, component: RoutedPage
        }))),
        { provide: Auth, useValue: { isLoggedIn: loggedIn, logout: () => loggedIn.set(false) } }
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
    expect(labels('.sidebar nav a')).toEqual(['Dashboard', 'Transactions', 'Alternatives', 'Investments']);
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
    dialog().querySelector<HTMLAnchorElement>('a[href="/transactions"]')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(dialog().open).toBe(false);
    expect(root.querySelector('.mobile-page')?.textContent).toBe('Transactions');
    expect(dialog().querySelector('a[aria-current="page"]')?.textContent).toContain('Transactions');
    open();
    await router.navigateByUrl('/investments');
    fixture.detectChanges();
    expect(dialog().open).toBe(false);
    expect(root.querySelector('.mobile-page')?.textContent).toBe('Investments');
  });

  it('closes the drawer and routes to Login when the user logs out', async () => {
    open();
    dialog().querySelector<HTMLButtonElement>('.drawer-logout')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(dialog().open).toBe(false);
    expect(loggedIn()).toBe(false);
    expect(router.url).toBe('/login');
  });
});
