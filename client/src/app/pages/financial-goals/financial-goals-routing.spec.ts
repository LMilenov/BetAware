import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, RouterOutlet } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { routes } from '../../app.routes';
import { demoRoutes } from '../../demo/demo.routes';
import { Auth } from '../../services/auth';
import { WORKSPACE_FINANCIAL_GOALS } from '../../workspace/workspace-data';

@Component({ imports: [RouterOutlet], template: '<router-outlet />' })
class GuardedLayout {}

@Component({ template: '<h1>Login stub</h1>' })
class LoginStub {}

describe('protected Financial Goals route', () => {
  it('uses the real auth guards for direct navigation and denies access after logout', async () => {
    const currentSession = signal<object | null>(null);
    const list = vi.fn(() => of({ items: [] }));
    TestBed.configureTestingModule({ providers: [
      provideRouter(routes.map(route => route.path === '' ? { ...route, component: GuardedLayout }
        : route.path === 'login' ? { path: 'login', component: LoginStub } : route)),
      { provide: Auth, useValue: { currentSession, getToken: () => currentSession() ? 'synthetic' : null } },
      { provide: WORKSPACE_FINANCIAL_GOALS, useValue: { list } },
    ] });
    const harness = await RouterTestingHarness.create();
    const router = TestBed.inject(Router);
    await harness.navigateByUrl('/financial-goals');
    expect(router.url).toBe('/login');
    expect(list).not.toHaveBeenCalled();
    currentSession.set({});
    await harness.navigateByUrl('/financial-goals');
    harness.detectChanges();
    expect(router.url).toBe('/financial-goals');
    expect(harness.routeNativeElement?.textContent).toContain('Financial Goals');
    expect(list).toHaveBeenCalledTimes(1);
    currentSession.set(null);
    await harness.navigateByUrl('/login');
    await harness.navigateByUrl('/financial-goals');
    expect(router.url).toBe('/login');
    expect(list).toHaveBeenCalledTimes(1);
  });

  it('shares Financial Goals within the guarded workspace routes', () => {
    expect(demoRoutes[0].children?.map(route => route.path)).toEqual([
      '', 'analytics', 'smart-insights', 'transactions', 'alternatives', 'investments', 'financial-goals', 'what-if',
    ]);
    const real = routes.find(route => route.path === '')!;
    expect(real.children?.map(route => route.path)).toEqual([
      '', 'analytics', 'smart-insights', 'transactions', 'alternatives', 'investments', 'financial-goals', 'what-if', 'account',
    ]);
    expect(real.children?.find(route => route.path === 'financial-goals')?.loadComponent).toBeTypeOf('function');
  });
});
