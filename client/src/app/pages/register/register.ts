import { Component, DestroyRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { timer } from 'rxjs';
import { Router, RouterLink } from '@angular/router';
import { Auth } from '../../services/auth';
import { ToastService } from '../../services/toast';
import { DemoAccountNotice } from '../../demo/demo-account-notice';
import { DemoSession } from '../../demo/demo-session';

import { UiIcon } from '../../components/ui-icon/ui-icon';

@Component({
  selector: 'app-register',
  imports: [UiIcon, FormsModule, RouterLink, DemoAccountNotice],
  templateUrl: './register.html',
  styleUrl: './register.css'
})
export class Register {
  protected readonly auth = inject(Auth);
  protected readonly demo = inject(DemoSession);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);
  private readonly toastService = inject(ToastService);

  protected displayName = '';
  protected email = '';
  protected password = '';
  protected confirmPassword = '';

  protected readonly loading = signal(false);
  protected readonly error = signal('');

  protected onSubmit(): void {
    if (this.loading() || this.demo.resume()) return;
    this.error.set('');

    if (!this.displayName.trim() || !this.email.trim() || !this.password) {
      this.error.set('Please fill in all required fields.');
      return;
    }

    if (this.password.length < 6) {
      this.error.set('Password must contain at least 6 characters.');
      return;
    }

    if (this.password !== this.confirmPassword) {
      this.error.set('Passwords do not match.');
      return;
    }

    this.loading.set(true);

    this.auth.register({
      displayName: this.displayName.trim(),
      email: this.email.trim(),
      password: this.password
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.toastService.success(
          'If registration succeeded, you can sign in. Check your email or open My Account to request a verification link.',
          'Registration submitted'
        );

        timer(1200).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
          this.loading.set(false);
          void this.router.navigateByUrl('/login');
        });
      },

      error: (err) => {
        this.loading.set(false);

        if (err.status === 429) {
          this.error.set('Too many registration requests. Please wait before trying again.');
          return;
        }

        if (Array.isArray(err.error)) {
          const identityErrors = err.error as {
            code?: string;
            description?: string;
          }[];

          const messages = identityErrors.map(({ code, description }) => {
            switch (code) {
              case 'DuplicateUserName':
              case 'DuplicateEmail':
                return 'Unable to create your account. Please try again.';

              case 'PasswordTooShort':
                return description ?? 'Password is too short.';

              case 'PasswordRequiresDigit':
                return 'Password must contain at least one number.';

              case 'PasswordRequiresLower':
                return 'Password must contain at least one lowercase letter.';

              case 'PasswordRequiresUpper':
                return 'Password must contain at least one uppercase letter.';

              case 'PasswordRequiresNonAlphanumeric':
                return 'Password must contain at least one special character.';

              default:
                return description ?? 'Unable to create your account. Please try again.';
            }
          });

          this.error.set([...new Set(messages)].join(' '));
          return;
        }

        this.error.set(
          err.error?.message ??
          err.error?.title ??
          'Unable to create your account. Please try again.'
        );
      }

    });
  }
}
