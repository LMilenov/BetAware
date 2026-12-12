import { Routes } from '@angular/router';

export const financialRoutes: Routes = [
  { path: '', loadComponent: () => import('../pages/dashboard/dashboard').then(m => m.Dashboard) },
  { path: 'analytics', loadComponent: () => import('../pages/analytics/analytics').then(m => m.Analytics) },
  { path: 'transactions', loadComponent: () => import('../pages/transactions/transactions').then(m => m.Transactions) },
  { path: 'alternatives', loadComponent: () => import('../pages/alternatives/alternatives').then(m => m.Alternatives) },
  { path: 'investments', loadComponent: () => import('../pages/investments/investments').then(m => m.Investments) },
];
