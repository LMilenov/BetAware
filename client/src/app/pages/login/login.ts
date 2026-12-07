import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Auth } from '../../services/auth';
import { ToastService } from '../../services/toast';

import { UiIcon } from '../../components/ui-icon/ui-icon';

@Component({
  selector: 'app-login',
  imports: [UiIcon, FormsModule, RouterLink],
  templateUrl: './login.html',
  styleUrl: './login.css'
})
export class Login {
  protected readonly auth = inject(Auth);
  private readonly router = inject(Router);
  private readonly toastService = inject(ToastService);

  protected email = '';
  protected password = '';

  protected readonly loading = signal(false);
  protected readonly error = signal('');

  protected onSubmit(): void {
    this.error.set('');

    if (!this.email.trim() || !this.password) {
      this.error.set('Please enter your email and password.');
      return;
    }

    this.loading.set(true);

    this.auth.login({
      email: this.email.trim(),
      password: this.password
    }).subscribe({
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
