// Test-only entry point. Copy to src/main.ts in a disposable Angular workspace.
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { CanActivateFn, Router, RouterLink, RouterOutlet, provideRouter } from '@angular/router';
import { App } from './app/app';
import { demoNetworkGuard } from './app/demo/demo-network-guard';
import { DemoSession } from './app/demo/demo-session';
import { provideDemoWorkspace } from './app/demo/demo-workspace-providers';
import { authInterceptor } from './app/interceptors/auth-interceptor';

@Component({
  imports: [RouterLink, RouterOutlet],
  template: `
    <nav aria-label="Local verification harness">
      <button (click)="start()">Start fixture</button>
      <button (click)="inspect()">Inspect browser requests</button>
      @if (network(); as evidence) { <output>{{ evidence }}</output> }
      @if (session.snapshot()) {
        <a routerLink="/fixture">Dashboard</a>
        <a routerLink="/fixture/transactions">Transactions</a>
        <a routerLink="/fixture/analytics">Analytics</a>
        <a routerLink="/fixture/alternatives">Alternatives</a>
        <a routerLink="/fixture/investments">Investments</a>
        <button (click)="reset()">Reset fixture</button>
        <button (click)="exit()">Exit fixture</button>
      }
    </nav>
    <router-outlet></router-outlet>
  `,
})
class Harness {
  readonly session = inject(DemoSession);
  private readonly router = inject(Router);
  readonly network = signal('');

  inspect() {
    const requests = performance.getEntriesByType('resource').filter(entry => {
      const type = (entry as PerformanceResourceTiming).initiatorType;
      return type === 'fetch' || type === 'xmlhttprequest' || new URL(entry.name).pathname.startsWith('/api/');
    });
    this.network.set(`Browser Fetch/XHR/API resources: ${requests.length}`);
  }

  start() {
    if (this.session.start()) void this.router.navigateByUrl('/fixture');
  }

  async reset() {
    const current = this.session.resume();
    if (!current) return;
    await this.router.navigateByUrl('/');
    this.session.reset(current);
    await this.router.navigateByUrl('/fixture');
  }

  exit() {
    const current = this.session.resume();
    if (current) this.session.exit(current);
    void this.router.navigateByUrl('/');
  }
}

const activeFixture: CanActivateFn = () => inject(DemoSession).resume() !== null ||
  inject(Router).parseUrl('/');

bootstrapApplication(App, {
  providers: [
    provideHttpClient(withInterceptors([demoNetworkGuard, authInterceptor])),
    provideRouter([{
      path: '', component: Harness, children: [{
        path: 'fixture', providers: provideDemoWorkspace('/fixture'), canActivateChild: [activeFixture],
        children: [
          { path: '', loadComponent: () => import('./app/pages/dashboard/dashboard').then(m => m.Dashboard) },
          { path: 'transactions', loadComponent: () => import('./app/pages/transactions/transactions').then(m => m.Transactions) },
          { path: 'analytics', loadComponent: () => import('./app/pages/analytics/analytics').then(m => m.Analytics) },
          { path: 'alternatives', loadComponent: () => import('./app/pages/alternatives/alternatives').then(m => m.Alternatives) },
          { path: 'investments', loadComponent: () => import('./app/pages/investments/investments').then(m => m.Investments) },
        ],
      }],
    }]),
  ],
}).catch(error => console.error(error));
