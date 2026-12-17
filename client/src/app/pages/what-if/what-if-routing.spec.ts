import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, RouterOutlet } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { routes } from '../../app.routes';
import { demoRoutes } from '../../demo/demo.routes';
import { Auth } from '../../services/auth';
import { FinancialGoalsService } from '../../services/financial-goals';
import { WhatIfBaselineService } from '../../services/what-if-baseline';

@Component({ imports: [RouterOutlet], template: '<router-outlet />' })
class Layout {}

@Component({ template: '<h1>Login stub</h1>' })
class LoginStub {}

describe('protected What If route', () => {
  it('requires a current session on direct navigation and on return after logout', async () => {
    const session = signal<object | null>(null);
    const get = vi.fn(() => of(null));
    const list = vi.fn(() => of({ items: [] }));
    TestBed.configureTestingModule({ providers: [
      provideRouter(routes.map(route => route.path === '' ? { ...route, component: Layout }
        : route.path === 'login' ? { path: 'login', component: LoginStub } : route)),
      { provide: Auth, useValue: { currentSession: session, getToken: () => session() ? 'synthetic' : null } },
      { provide: WhatIfBaselineService, useValue: { get } },
      { provide: FinancialGoalsService, useValue: { list } },
    ] });
    const harness = await RouterTestingHarness.create();
    const router = TestBed.inject(Router);
    await harness.navigateByUrl('/what-if');
    expect(router.url).toBe('/login');
    expect(get).not.toHaveBeenCalled();
    session.set({});
    await harness.navigateByUrl('/what-if');
    harness.detectChanges();
    expect(router.url).toBe('/what-if');
    expect(harness.routeNativeElement?.textContent).toContain('What If Simulator');
    expect(get).toHaveBeenCalledTimes(1);
    expect(list).toHaveBeenCalledTimes(1);
    session.set(null);
    await harness.navigateByUrl('/login');
    await harness.navigateByUrl('/what-if');
    expect(router.url).toBe('/login');
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('is lazy in both guarded workspaces', () => {
    expect(routes.find(route => route.path === '')?.children?.find(route => route.path === 'what-if')?.loadComponent)
      .toBeTypeOf('function');
    expect(demoRoutes[0].children?.some(route => route.path === 'what-if')).toBe(true);
  });
});
