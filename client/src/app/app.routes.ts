
import { Routes } from '@angular/router';
import { authGuard } from './auth.guard';
import { AppLayout } from './layout/app-layout';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () =>
      import('./pages/login/login').then(m => m.Login)
  },
  {
    path: 'register',
    loadComponent: () =>
      import('./pages/register/register').then(m => m.Register)
  },
  ...(['forgot-password', 'reset-password', 'verify-email'] as const).map(mode => ({
    path: mode,
    data: { mode },
    loadComponent: () => import('./pages/account/account-link-page').then(m => m.AccountLinkPage),
  })),
  {
    path: '',
    component: AppLayout,
    canActivate: [authGuard],
    canActivateChild: [authGuard],
    children: [
      {
        path: '',
        loadComponent: () =>
          import('./pages/dashboard/dashboard').then(m => m.Dashboard)
      },
      {
        path: 'analytics',
        loadComponent: () =>
          import('./pages/analytics/analytics').then(m => m.Analytics)
      },
      {
        path: 'transactions',
        loadComponent: () =>
          import('./pages/transactions/transactions').then(m => m.Transactions)
      },
      {
        path: 'alternatives',
        loadComponent: () =>
          import('./pages/alternatives/alternatives').then(m => m.Alternatives)
      },
      {
        path: 'account',
        loadComponent: () => import('./pages/account/my-account').then(m => m.MyAccount)
      },
      {
        path: 'investments',
        loadComponent: () =>
          import('./pages/investments/investments').then(m => m.Investments)
      }
    ]
  },
  {
    path: '**',
    redirectTo: ''
  }
];
