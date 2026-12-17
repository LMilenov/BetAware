import { seedDemoGoals } from './demo-goal-seed';
import { inject } from '@angular/core';
import { CanActivateFn, RedirectCommand, Router } from '@angular/router';
import { DemoSession } from './demo-session';

export const demoGuard: CanActivateFn = () => {
  const session = inject(DemoSession);
  const router = inject(Router);

  session.prepareGoals(seedDemoGoals);
  if (session.resume()) return true;

  const target = session.mode() === 'authenticated'
    ? router.createUrlTree(['/'])
    : router.createUrlTree(['/login'], { queryParams: { demo: 'start' } });
  return new RedirectCommand(target, { replaceUrl: true });
};
