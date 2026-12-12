import { Routes } from '@angular/router';
import { authGuard } from './auth.guard';
import { AppLayout } from './layout/app-layout';
import { financialRoutes } from './workspace/financial-routes';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./pages/login/login').then(m => m.Login)
  },
  {
    path: 'register',
    loadComponent: () => import('./pages/register/register').then(m => m.Register)
  },
  ...(['forgot-password', 'reset-password', 'verify-email'] as const).map(mode => ({
    path: mode,
    data: { mode },
    loadComponent: () => import('./pages/account/account-link-page').then(m => m.AccountLinkPage),
  })),
  { path: 'demo', loadChildren: () => import('./demo/demo.routes').then(m => m.demoRoutes) },
  {
    path: '',
    component: AppLayout,
    canActivate: [authGuard],
    canActivateChild: [authGuard],
    children: [
      ...financialRoutes,
      { path: 'account', loadComponent: () => import('./pages/account/my-account').then(m => m.MyAccount) },
    ],
  },
  { path: '**', redirectTo: '' }
];
