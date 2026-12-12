import { Location } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule, NgForm } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { Account, AccountLink } from '../../services/account';
import { Auth } from '../../services/auth';
import { DemoSession } from '../../demo/demo-session';
import { DemoAccountNotice } from '../../demo/demo-account-notice';
import { differentPassword, passwordFormError, passwordRequirements } from './account-password';

type Mode = 'forgot-password' | 'reset-password' | 'verify-email';

@Component({
  selector: 'app-account-link-page',
  imports: [FormsModule, RouterLink, DemoAccountNotice],
  templateUrl: './account-link-page.html',
  styleUrl: './account.css',
})
export class AccountLinkPage {
  private readonly account = inject(Account);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly demo = inject(DemoSession);
  protected readonly auth = inject(Auth);
  protected readonly mode: Mode = inject(ActivatedRoute).snapshot.data['mode'];
  protected readonly passwordRequirements = passwordRequirements;
  protected readonly busy = signal(false);
  protected readonly showPassword = signal(false);
  protected readonly status = signal('');
  protected readonly error = signal('');
  protected readonly invalidLink = signal(false);
  protected email = '';
  protected password = '';
  protected confirmation = '';
  private link?: AccountLink;

  constructor() {
    const route = inject(ActivatedRoute);
    const location = inject(Location);
    let first = true;
    route.fragment.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(fragment => {
      if (!first && fragment === null) return;
      first = false;
      if (fragment !== null || Object.keys(route.snapshot.queryParams).length !== 0) {
        // Preserve the link only in memory. Reloading requires reopening the email.
        location.replaceState('/' + this.mode, '', location.getState());
      }
      this.readLink(fragment);
    });
  }

  private readLink(fragment: string | null): void {
    if (this.mode === 'forgot-password') return;
    this.link = undefined;
    this.status.set('');
    this.error.set('');
    this.password = '';
    this.confirmation = '';

    const params = new URLSearchParams(fragment ?? '');
    const userId = params.get('userId') ?? '';
    const token = params.get('token') ?? '';
    if (params.getAll('userId').length !== 1 || params.getAll('token').length !== 1 ||
        !/^[\w-]{1,450}$/.test(userId) || !/^[\w-]{1,2048}$/.test(token)) {
      this.invalidLink.set(true);
      return;
    }
    this.invalidLink.set(false);
    this.link = { userId, token };
  }

  protected submit(form: NgForm): void {
    if (this.busy() || this.status() || form.invalid || this.demo.resume()) return;
    this.error.set('');
    const forgot = this.mode === 'forgot-password';
    const reset = this.mode === 'reset-password';
    const resend = this.mode === 'verify-email' && this.invalidLink();

    if (reset) {
      if (!this.link) return;
      const error = passwordFormError(this.password, this.confirmation);
      if (error) {
        this.error.set(error);
        return;
      }
    }

    const submittedLink = this.link;
    const request = forgot ? this.account.forgotPassword(this.email.trim()) :
      resend ? this.account.resendVerification(this.email.trim()) :
      reset ? this.account.resetPassword(this.link!, this.password) :
      this.account.confirmEmail(this.link!, this.password);

    this.busy.set(true);
    request.pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.busy.set(false))).subscribe({
      next: () => {
        if (submittedLink !== this.link) return;
        this.status.set(forgot
          ? 'If an eligible account exists for this email address, you will receive instructions to reset your password.'
          : resend ? 'If the email can be verified, you will receive instructions to verify it.'
          : reset ? 'Your password has been reset. Sign in with your new password.'
          : 'Your email has been verified. You can now use it for password recovery.');
        this.link = undefined;
        this.invalidLink.set(false);
        form.resetForm();
      },
      error: (error) => {
        if (submittedLink !== this.link) return;
        if (error.status === 429) {
          this.error.set('Too many requests. Please wait before trying again.');
        } else if (error.status === 400 && !forgot && !resend) {
          this.error.set(reset && error.error?.title === passwordRequirements ? passwordRequirements
            : reset && error.error?.title === differentPassword ? differentPassword
            : 'This link is invalid or expired, or the credentials do not match. Check the link or request a new one.');
        } else {
          this.error.set('Unable to complete this request. Please try again.');
        }
      },
    });
  }
}
