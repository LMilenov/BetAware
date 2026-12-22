import { Routes } from '@angular/router';

export const financialRoutes: Routes = [
  { path: '', loadComponent: () => import('../pages/dashboard/dashboard').then(m => m.Dashboard) },
  { path: 'analytics', loadComponent: () => import('../pages/analytics/analytics').then(m => m.Analytics) },
  { path: 'smart-insights', title: 'Smart Insights', loadComponent: () => import('../pages/smart-insights/smart-insights').then(m => m.SmartInsightsPage) },
  { path: 'transactions', loadComponent: () => import('../pages/transactions/transactions').then(m => m.Transactions) },
  { path: 'alternatives', loadComponent: () => import('../pages/alternatives/alternatives').then(m => m.Alternatives) },
  { path: 'investments', loadComponent: () => import('../pages/investments/investments').then(m => m.Investments) },
  { path: 'financial-goals', title: 'Financial Goals', loadComponent: () => import('../pages/financial-goals/financial-goals').then(m => m.FinancialGoalsPage) },
  { path: 'what-if', title: 'What If', loadComponent: () => import('../pages/what-if/what-if').then(m => m.WhatIfPage) },
];
