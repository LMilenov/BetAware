import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Modal } from '../components/modal/modal';
import { ToastService } from '../services/toast';
import { DemoError, DemoSession } from './demo-session';
import { demoStatus } from './demo-status';

type DemoAction = 'reset' | 'exit' | 'login' | 'registration';

const promptText = {
  reset: { title: 'Reset Demo', detail: 'All demo changes will be discarded and the original sample data will be restored.', confirm: 'Reset demo' },
  exit: { title: 'Exit Demo', detail: 'Your temporary demo edits will be discarded when you leave.', confirm: 'Exit demo' },
  login: { title: 'Sign In', detail: 'Your temporary demo edits will be discarded and will not be transferred to your account.', confirm: 'Continue to sign in' },
  registration: { title: 'Create Account', detail: 'Your temporary demo edits will be discarded and will not be transferred to a real account.', confirm: 'Continue to registration' },
} as const;

@Component({
  selector: 'app-demo-layout',
  imports: [RouterLink, RouterLinkActive, RouterOutlet, Modal],
  templateUrl: './demo-layout.html',
  styleUrl: './demo-layout.css',
})
export class DemoLayout {
  protected readonly session = inject(DemoSession);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  protected readonly pages = [
    { label: 'Dashboard', path: '/demo' },
    { label: 'Transactions', path: '/demo/transactions' },
    { label: 'Analytics', path: '/demo/analytics' },
    { label: 'Alternatives', path: '/demo/alternatives' },
    { label: 'Investments', path: '/demo/investments' },
  ] as const;

  protected readonly action = signal<DemoAction | null>(null);
  protected readonly prompt = computed(() => {
    const action = this.action();
    return action ? promptText[action] : null;
  });
  // Recreate even the Dashboard outlet on a same-URL reset. Other writes leave the active page intact.
  protected readonly outlet = signal({ generation: 0 });
  protected readonly resetError = signal('');
  protected readonly notice = computed(() => {
    const state = this.session.persistence();
    return state === 'cleanup-unconfirmed' && this.session.snapshot()
      ? 'This demo is temporary. The browser also prevented confirmation that older demo data was removed.'
      : demoStatus[state];
  });

  constructor() {
    effect(() => {
      if (this.session.mode() !== 'authenticated') return;
      untracked(() => {
        this.session.resume();
        const cleanup = this.session.persistence() === 'cleanup-unconfirmed' ? ' ' + demoStatus['cleanup-unconfirmed'] : '';
        this.toast.info('You signed in to a real account in another tab. Your demo edits were not transferred.' + cleanup, 'Demo ended');
        void this.router.navigateByUrl('/', { replaceUrl: true });
      });
    });
  }

  protected ask(action: DemoAction): void {
    this.resetError.set('');
    this.action.set(action);
  }

  protected cancel(): void {
    this.action.set(null);
  }

  protected async confirm(): Promise<void> {
    const action = this.action();
    const snapshot = this.session.resume();
    this.cancel();
    if (!action || !snapshot) return;

    if (action === 'reset') {
      try {
        this.session.reset(snapshot);
      } catch (error) {
        if (error instanceof DemoError) {
          this.resetError.set('The demo could not be reset. Your previous demo data has been preserved.');
          return;
        }
        throw error;
      }
      this.outlet.update(({ generation }) => ({ generation: generation + 1 }));
      await this.router.navigateByUrl('/demo', { replaceUrl: true });
      return;
    }

    if (action === 'registration') this.session.leaveForRegistration(snapshot);
    else if (action === 'login') this.session.leaveForLogin(snapshot);
    else this.session.exit(snapshot);

    await this.router.navigateByUrl(action === 'registration' ? '/register' : '/login', { replaceUrl: true });
  }
}
