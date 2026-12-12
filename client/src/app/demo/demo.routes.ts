import { Routes } from '@angular/router';
import { financialRoutes } from '../workspace/financial-routes';
import { demoGuard } from './demo-guard';
import { DemoLayout } from './demo-layout';
import { provideDemoWorkspace } from './demo-workspace-providers';

export const demoRoutes: Routes = [{
  path: '',
  component: DemoLayout,
  providers: provideDemoWorkspace('/demo'),
  canActivate: [demoGuard],
  canActivateChild: [demoGuard],
  children: financialRoutes,
}];
