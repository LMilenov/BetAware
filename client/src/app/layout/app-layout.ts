import { Component, computed, effect, inject, untracked } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { UiIcon } from '../components/ui-icon/ui-icon';
import { Account } from '../services/account';
import { Auth } from '../services/auth';
import { ToastService } from '../services/toast';
import { avatarInitials } from './avatar-initials';
import { WorkspaceFrame } from './workspace-frame';

@Component({
  selector: 'app-layout',
  imports: [RouterLink, RouterLinkActive, RouterOutlet, UiIcon, WorkspaceFrame],
  templateUrl: './app-layout.html',
  styleUrl: './session-navigation.css',
})
export class AppLayout {
  private readonly auth = inject(Auth);
  private readonly account = inject(Account);
  private readonly router = inject(Router);
  private readonly toastService = inject(ToastService);

  protected readonly displayName = computed(() => this.account.currentProfile()?.displayName?.trim() || 'Account');
  protected readonly initials = computed(() => avatarInitials(this.account.currentProfile()?.displayName ?? ''));

  constructor() {
    effect(onCleanup => {
      if (!this.auth.isLoggedIn()) {
        void this.router.navigateByUrl('/login', { replaceUrl: true });
        return;
      }
      this.auth.currentSession();
      if (untracked(this.account.currentProfile)) return;

      const request = untracked(() => this.account.profile().subscribe({ error: () => {} }));
      onCleanup(() => request.unsubscribe());
    });
  }

  protected logout(frame: WorkspaceFrame): void {
    frame.closeDrawer();
    this.auth.logout();
    this.toastService.info('You have successfully signed out of your account.', 'Logged out');
  }
}
