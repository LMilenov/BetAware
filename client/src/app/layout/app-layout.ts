import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, ElementRef, effect, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { UiIcon, UiIconName } from '../components/ui-icon/ui-icon';
import { Auth } from '../services/auth';
import { ToastService } from '../services/toast';

@Component({
  selector: 'app-layout',
  imports: [NgTemplateOutlet, RouterLink, RouterLinkActive, RouterOutlet, UiIcon],
  templateUrl: './app-layout.html',
  styleUrl: './app-layout.css'
})
export class AppLayout {
  private readonly auth = inject(Auth);
  private readonly router = inject(Router);
  private readonly toastService = inject(ToastService);
  private readonly drawer = viewChild<ElementRef<HTMLDialogElement>>('drawer');

  protected readonly items: readonly { label: string; path: string; icon: UiIconName }[] = [
    { label: 'Dashboard', path: '/', icon: 'dashboard' },
    { label: 'Analytics', path: '/analytics', icon: 'balance' },
    { label: 'Transactions', path: '/transactions', icon: 'transactions' },
    { label: 'Alternatives', path: '/alternatives', icon: 'alternatives' },
    { label: 'Investments', path: '/investments', icon: 'investments' },
    { label: 'My Account', path: '/account', icon: 'account' }
  ];
  protected readonly currentPage = signal(this.pageName(this.router.url));
  protected readonly drawerOpen = signal(false);

  constructor() {
    const mobile = inject(DOCUMENT).defaultView?.matchMedia?.('(max-width: 767.98px)');
    const onBreakpointChange = () => this.closeDrawer();
    mobile?.addEventListener('change', onBreakpointChange);
    inject(DestroyRef).onDestroy(() => mobile?.removeEventListener('change', onBreakpointChange));

    this.router.events.pipe(takeUntilDestroyed()).subscribe(event => {
      if (event instanceof NavigationEnd) {
        this.currentPage.set(this.pageName(event.urlAfterRedirects));
        this.closeDrawer();
      }
    });

    effect(() => {
      if (!this.auth.isLoggedIn()) {
        this.closeDrawer();
        void this.router.navigateByUrl('/login', { replaceUrl: true });
      }
    });
  }

  protected openDrawer(): void {
    const dialog = this.drawer()?.nativeElement;
    if (dialog && !dialog.open) {
      dialog.showModal();
      this.drawerOpen.set(true);
    }
  }

  protected closeDrawer(): void {
    const dialog = this.drawer()?.nativeElement;
    if (dialog?.open) {
      dialog.close();
    }
    this.drawerOpen.set(false);
  }

  protected logout(): void {
    this.closeDrawer();
    this.auth.logout();
    this.toastService.info('You have successfully signed out of your account.', 'Logged out');
  }

  private pageName(url: string): string {
    return this.items.find(item => item.path === url.split(/[?#]/, 1)[0])?.label ?? 'Dashboard';
  }
}
