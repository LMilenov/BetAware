import { seedDemoGoals } from '../../demo/demo-goal-seed';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Auth } from '../../services/auth';
import { ToastService } from '../../services/toast';
import { DemoAccountNotice } from '../../demo/demo-account-notice';
import { DemoSession } from '../../demo/demo-session';

import { UiIcon } from '../../components/ui-icon/ui-icon';

@Component({
  selector: 'app-login',
  imports: [UiIcon, FormsModule, RouterLink, DemoAccountNotice],
  templateUrl: './login.html',
  styleUrl: './login.css'
})
export class Login {
  protected readonly auth = inject(Auth);
  protected readonly demo = inject(DemoSession);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);
  private readonly toastService = inject(ToastService);

  protected readonly demoInvitation = inject(ActivatedRoute).snapshot.queryParamMap.get('demo') === 'start';
  protected readonly demoLoading = signal(false);
  protected readonly demoError = signal('');

  protected async startDemo(): Promise<void> {
    if (this.loading() || this.demoLoading()) return;
    this.demoLoading.set(true);
    this.demoError.set('');
    try {
      this.demo.prepareGoals(seedDemoGoals);
      const current = this.demo.start();
      if (!current && this.demo.transition() === 'upgrade-blocked') return;
      const opened = await this.router.navigateByUrl(current ? '/demo' : '/', { replaceUrl: true });
      if (!opened && !this.destroyRef.destroyed) this.demoError.set('Unable to open the demo. Try again.');
    } catch {
      if (!this.destroyRef.destroyed) this.demoError.set('Unable to open the demo. Try again.');
    } finally {
      if (!this.destroyRef.destroyed) this.demoLoading.set(false);
    }
  }

  protected email = '';
  protected password = '';

  protected readonly loading = signal(false);
  protected readonly error = signal('');

  protected onSubmit(): void {
    if (this.loading() || this.demoLoading() || this.demo.resume()) return;
    this.error.set('');

    if (!this.email.trim() || !this.password) {
      this.error.set('Please enter your email and password.');
      return;
    }

    this.loading.set(true);

    this.auth.login({
      email: this.email.trim(),
      password: this.password
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.loading.set(false);

        this.toastService.success(
          'You have successfully signed in.',
          'Welcome back!'
        );

        void this.router.navigateByUrl('/');
      },
      error: (err) => {
        this.loading.set(false);

        if (err.status === 429) {
          this.error.set('Too many sign-in requests. Please wait before trying again.');
          return;
        }

        this.error.set(
          err.status === 401
            ? 'Invalid email or password.'
            : 'Unable to log in. Please try again.'
        );
      }
    });
  }
}
