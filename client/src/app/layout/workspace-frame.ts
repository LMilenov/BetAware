import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, ElementRef, Injector, TemplateRef, afterNextRender, computed, inject, input, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { UiIcon, UiIconName } from '../components/ui-icon/ui-icon';

const links: readonly { label: string; path: string; icon: UiIconName }[] = [
  { label: 'Dashboard', path: '', icon: 'dashboard' },
  { label: 'Transactions', path: '/transactions', icon: 'transactions' },
  { label: 'Analytics', path: '/analytics', icon: 'analytics' },
  { label: 'Smart Insights', path: '/smart-insights', icon: 'balance' },
  { label: 'Alternatives', path: '/alternatives', icon: 'alternatives' },
  { label: 'Investments', path: '/investments', icon: 'investments' },
  { label: 'Financial Goals', path: '/financial-goals', icon: 'other' },
  { label: 'What If', path: '/what-if', icon: 'calculator' },
];

@Component({
  selector: 'app-workspace-frame',
  imports: [NgTemplateOutlet, RouterLink, RouterLinkActive, UiIcon],
  templateUrl: './workspace-frame.html',
  styleUrl: './workspace-frame.css',
})
export class WorkspaceFrame {
  readonly demo = input(false);
  readonly footer = input.required<TemplateRef<unknown>>();

  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly drawer = viewChild.required<ElementRef<HTMLDialogElement>>('drawer');
  private readonly content = viewChild.required<ElementRef<HTMLElement>>('content');
  private readonly menu = viewChild.required<ElementRef<HTMLButtonElement>>('menu');
  private readonly url = signal(this.router.url);
  private focusPending = false;

  protected readonly drawerOpen = signal(false);
  protected readonly items = computed(() => links.map(item => ({
    ...item, url: (this.demo() ? '/demo' : '') + item.path || '/',
  })));
  protected readonly home = computed(() => this.items()[0].url);
  protected readonly currentPage = computed(() => {
    const path = this.url().split(/[?#]/, 1)[0];
    return this.items().find(item => item.url === path)?.label ?? (path === '/account' ? 'My Account' : 'Dashboard');
  });

  constructor() {
    const mobile = inject(DOCUMENT).defaultView?.matchMedia?.('(max-width: 767.98px)');
    const onBreakpointChange = () => this.closeDrawer();
    mobile?.addEventListener('change', onBreakpointChange);
    inject(DestroyRef).onDestroy(() => mobile?.removeEventListener('change', onBreakpointChange));

    this.router.events.pipe(takeUntilDestroyed()).subscribe(event => {
      if (!(event instanceof NavigationEnd)) return;
      this.url.set(event.urlAfterRedirects);
      const focus = this.focusPending || this.drawerOpen();
      this.focusPending = false;
      this.closeDrawer();
      if (focus) this.focusHeading();
    });
  }

  selectRoute(event: MouseEvent, target: string): void {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (this.router.url === target) {
      this.closeDrawer();
      this.focusHeading();
      return;
    }
    this.focusPending = true;
  }

  openDrawer(): void {
    const dialog = this.drawer().nativeElement;
    if (!dialog.open) {
      dialog.showModal();
      this.drawerOpen.set(true);
    }
  }

  closeDrawer(): void {
    if (this.drawerOpen()) {
      this.drawer().nativeElement.close();
      this.drawerOpen.set(false);
      this.menu().nativeElement.focus();
    }
  }

  private focusHeading(): void {
    afterNextRender(() => {
      const heading = this.content().nativeElement.querySelector<HTMLElement>('h1');
      if (!heading) return;
      heading.tabIndex = -1;
      heading.focus();
      if (heading.hasAttribute('data-reveal-on-focus')) heading.scrollIntoView?.({ block: 'nearest' });
    }, { injector: this.injector });
  }
}
