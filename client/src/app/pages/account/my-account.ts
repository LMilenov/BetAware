import { Component, DestroyRef, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule, NgForm } from '@angular/forms';
import { Observable, finalize } from 'rxjs';
import { Account, AccountProfile } from '../../services/account';
import { Auth } from '../../services/auth';
import { ToastService } from '../../services/toast';
import { differentPassword, passwordFormError, passwordRequirements } from './account-password';

type Operation = 'load' | 'profile' | 'verification' | 'password';

@Component({
  selector: 'app-my-account',
  imports: [FormsModule],
  templateUrl: './my-account.html',
  styleUrl: './account.css',
})
export class MyAccount {
  private readonly account = inject(Account);
  private readonly destroyRef = inject(DestroyRef);
  private readonly toast = inject(ToastService);

  protected readonly profile = this.account.currentProfile;
  protected readonly active = signal<Operation | null>(null);
  protected readonly result = signal<{ operation: Operation; error: boolean; message: string } | null>(null);
  protected readonly showPasswords = signal(false);
  protected readonly requirements = passwordRequirements;
  protected displayName = '';
  protected currentPassword = '';
  protected newPassword = '';
  protected confirmation = '';

  constructor() {
    const auth = inject(Auth);
    let session = auth.currentSession();
    effect(() => {
      const current = auth.currentSession();
      if (current === session) return;
      session = current;
      this.currentPassword = this.newPassword = this.confirmation = '';
      this.showPasswords.set(false);
      this.result.set(null);
    });
    effect(() => {
      this.displayName = this.profile()?.displayName ?? '';
    });
    this.load();
  }

  protected load(): void {
    this.run('load', () => this.account.profile(), profile => this.setProfile(profile),
      'Unable to load your account. Please try again.');
  }

  protected updateProfile(form: NgForm): void {
    if (form.invalid || !this.displayName.trim()) {
      this.result.set({ operation: 'profile', error: true, message: 'Enter a display name between 1 and 80 characters.' });
      return;
    }
    this.run('profile', () => this.account.updateDisplayName(this.displayName.trim()), profile => {
      this.setProfile(profile);
      this.result.set({ operation: 'profile', error: false, message: 'Display name updated.' });
    }, 'Unable to update your display name. Please try again.');
  }

  protected requestVerification(): void {
    const email = this.profile()?.email;
    if (!email) return;
    this.run('verification', () => this.account.resendVerification(email), () => {
      this.result.set({ operation: 'verification', error: false,
        message: 'If the email can be verified, you will receive instructions to verify it.' });
    }, 'Unable to request a verification link. Please try again.');
  }

  protected changePassword(form: NgForm): void {
    if (form.invalid || this.active()) return;
    const message = passwordFormError(this.newPassword, this.confirmation) ||
      (this.currentPassword === this.newPassword ? differentPassword : '');
    if (message) {
      this.result.set({ operation: 'password', error: true, message });
      return;
    }
    this.run('password', () => this.account.changePassword(this.currentPassword, this.newPassword), () => {
      form.resetForm();
      this.showPasswords.set(false);
      this.toast.success('Sign in with your new password.', 'Password changed');
    }, 'Unable to change your password. Check your current password and the new password requirements.');
  }

  private setProfile(profile: AccountProfile): void {
    this.displayName = profile.displayName;
  }

  private run<T>(operation: Operation, request: () => Observable<T>, done: (value: T) => void, failure: string): void {
    if (this.active()) return;
    this.active.set(operation);
    this.result.set(null);
    request().pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.active.set(null))).subscribe({
      next: done,
      error: error => this.result.set({ operation, error: true,
        message: error.status === 429 ? 'Too many requests. Please wait before trying again.' : failure }),
    });
  }
}
